import { randomUUID } from "crypto";
import fs from "fs/promises";
import path from "path";
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import sharp from "sharp";
import { R2_PRIVATE_BUCKET, R2_PUBLIC_BASE_URL, R2_PUBLIC_BUCKET } from "../config";
import r2 from "../config/r2";
import HttpException from "../exceptions/HttpException";
import logger from "../utils/logger";

const PUBLIC_PREFIX = "media/";
// Customer files live in the private bucket. Only admins get (temporary) links to them.
const PRIVATE_PREFIX = "inquiries/";
const PRIVATE_URL_SCHEME = "r2-private://";
const PRIVATE_LINK_SECONDS = 24 * 60 * 60;

const MAX_IMAGE_SIZE = 1600;
const WEBP_QUALITY = 82;

// One image at a time keeps memory low on the small server.
sharp.concurrency(1);

const isPdf = (buffer: Buffer) => buffer.subarray(0, 5).toString("latin1") === "%PDF-";

const toWebp = async (buffer: Buffer) => {
    try {
        return await sharp(buffer)
            .rotate()
            .resize({ width: MAX_IMAGE_SIZE, height: MAX_IMAGE_SIZE, fit: "inside", withoutEnlargement: true })
            .webp({ quality: WEBP_QUALITY })
            .toBuffer();
    } catch {
        throw new HttpException(400, "The file is not a supported image.");
    }
};

const removeTempFile = (filePath: string) => fs.unlink(filePath).catch(() => undefined);

// Public site images (shrunk to WebP) and PDFs (kept as they are).
const uploadImage = async (filePath: string) => {
    try {
        if (!R2_PUBLIC_BUCKET || !R2_PUBLIC_BASE_URL) {
            throw new Error("R2 public storage is not configured.");
        }

        const original = await fs.readFile(filePath);
        const pdf = isPdf(original);
        const key = `${PUBLIC_PREFIX}${randomUUID()}.${pdf ? "pdf" : "webp"}`;

        await r2.send(
            new PutObjectCommand({
                Bucket: R2_PUBLIC_BUCKET,
                Key: key,
                Body: pdf ? original : await toWebp(original),
                ContentType: pdf ? "application/pdf" : "image/webp",
                CacheControl: "public, max-age=31536000, immutable",
            }),
        );

        return { secureUrl: `${R2_PUBLIC_BASE_URL.replace(/\/+$/, "")}/${key}`, publicId: key };
    } finally {
        await removeTempFile(filePath);
    }
};

const uploadImages = async (filePaths: string[]) => {
    const uploaded: Array<{ secureUrl: string; publicId: string }> = [];
    try {
        for (const filePath of filePaths) {
            uploaded.push(await uploadImage(filePath));
        }
    } catch (error) {
        await Promise.all(filePaths.map(removeTempFile));
        await Promise.all(uploaded.map(item => deleteImage(item.publicId)));
        throw error;
    }
    return uploaded;
};

// Customer inquiry files: stored unchanged in the private bucket.
const uploadPrivateFiles = async (filePaths: string[]) => {
    try {
        if (!R2_PRIVATE_BUCKET) {
            throw new Error("R2 private storage is not configured.");
        }

        const uploaded: Array<{ secureUrl: string; publicId: string }> = [];
        for (const filePath of filePaths) {
            const key = `${PRIVATE_PREFIX}${randomUUID()}${path.extname(filePath).toLowerCase()}`;
            await r2.send(
                new PutObjectCommand({
                    Bucket: R2_PRIVATE_BUCKET,
                    Key: key,
                    Body: await fs.readFile(filePath),
                    ContentType: "application/octet-stream",
                }),
            );
            uploaded.push({ secureUrl: `${PRIVATE_URL_SCHEME}${key}`, publicId: key });
        }
        return uploaded;
    } finally {
        await Promise.all(filePaths.map(removeTempFile));
    }
};

// Turns a stored private address into a temporary download link. Other URLs are returned unchanged.
const getFileUrl = async (url: string) => {
    if (!url.startsWith(PRIVATE_URL_SCHEME)) {
        return url;
    }
    return getSignedUrl(
        r2,
        new GetObjectCommand({
            Bucket: R2_PRIVATE_BUCKET,
            Key: url.slice(PRIVATE_URL_SCHEME.length),
            ResponseContentDisposition: "attachment",
        }),
        { expiresIn: PRIVATE_LINK_SECONDS },
    );
};

// Never blocks the admin's action: a file that could not be deleted is logged.
const deleteImage = async (publicId: string) => {
    const Bucket = publicId.startsWith(PRIVATE_PREFIX) ? R2_PRIVATE_BUCKET : R2_PUBLIC_BUCKET;
    try {
        await r2.send(new DeleteObjectCommand({ Bucket, Key: publicId }));
        return { result: "ok" };
    } catch (error) {
        logger.error("Failed to delete file from R2", { publicId, error });
        return { result: "failed" };
    }
};

export default { uploadImage, uploadImages, uploadPrivateFiles, getFileUrl, deleteImage };
