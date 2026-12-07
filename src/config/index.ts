import { config } from "dotenv";
config({ path: `.env` });

export const {
    NODE_ENV,
    PORT,
    CORS_ALLOWED_ORIGINS,
    DATABASE_URL,
    LOG_LEVEL,
    R2_ACCOUNT_ID,
    R2_ACCESS_KEY_ID,
    R2_SECRET_ACCESS_KEY,
    R2_PUBLIC_BUCKET,
    R2_PRIVATE_BUCKET,
    R2_PUBLIC_BASE_URL,
    JWT_SECRET,
    BCRYPT_PEPPER,
    SMTP_HOST,
    SMTP_PORT,
    SMTP_SECURE,
    SMTP_USER,
    SMTP_PASS,
    SMTP_FROM,
    ADMIN_EMAILS,
    COMPANY_LOGO_URL,
    COOKIE_SAME_SITE,
    COOKIE_SECURE,
} = process.env;
