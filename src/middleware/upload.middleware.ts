import fs from "fs";
import path from "path";
import multer from "multer";
import HttpException from "../exceptions/HttpException";

const uploadDir = path.join(process.cwd(), "tmp", "uploads");
fs.mkdirSync(uploadDir, { recursive: true });

const storage = multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, uploadDir),
    filename: (_req, file, cb) => {
        const safeOriginal = file.originalname.replace(/[^a-zA-Z0-9.\-_]/g, "_");
        cb(null, `${Date.now()}-${safeOriginal}`);
    },
});

const ALLOWED_EXTENSIONS = new Set([
    ".jpg", ".jpeg", ".png", ".webp", ".gif", ".avif", ".heic", ".pdf",
    // Technical drawings customers attach to inquiries
    ".stl", ".step", ".stp", ".iges", ".igs", ".dwg", ".dxf", ".zip",
]);

const upload = multer({
    storage,
    fileFilter: (_req, file, cb) => {
        if (ALLOWED_EXTENSIONS.has(path.extname(file.originalname).toLowerCase())) {
            return cb(null, true);
        }
        return cb(new HttpException(400, "This file type is not allowed."));
    },
    limits: { fileSize: 10 * 1024 * 1024 },
});

export default upload;
