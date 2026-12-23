const { Pool } = require("pg");

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error("DATABASE_URL environment variable is required.");
}

const useSsl =
  process.env.DATABASE_SSL === "true" ||
  (!connectionString.includes("localhost") && !connectionString.includes("127.0.0.1"));

const pool = new Pool({
  connectionString,
  ssl: useSsl ? { rejectUnauthorized: false } : false
});

async function initDb() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS students (
      id TEXT PRIMARY KEY,
      verified BOOLEAN DEFAULT FALSE,
      verified_at TIMESTAMPTZ,
      verified_by TEXT,
      name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      matric_number TEXT,
      faculty TEXT,
      department TEXT,
      phone_number TEXT,
      password_hash TEXT,
      wallet_balance NUMERIC(12, 2) DEFAULT 0,
      opay_connected BOOLEAN DEFAULT FALSE,
      created_at TIMESTAMPTZ DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS vendors (
      id TEXT PRIMARY KEY,
      student_id TEXT REFERENCES students(id) ON DELETE CASCADE,
      category TEXT,
      name TEXT NOT NULL,
      rating NUMERIC(3, 2) DEFAULT 0, 
      reviews_count INTEGER DEFAULT 0,
      completed_transactions INTEGER DEFAULT 0,
      verified BOOLEAN DEFAULT FALSE,
      featured BOOLEAN DEFAULT FALSE,
      call_contact TEXT,
      whatsapp_contact TEXT,
      created_at TIMESTAMPTZ DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS listings (
      id TEXT PRIMARY KEY,
      vendor_id TEXT NOT NULL REFERENCES vendors(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      type TEXT NOT NULL DEFAULT 'product',
      price NUMERIC(12, 2) NOT NULL DEFAULT 0,
      stock INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS orders (
      id TEXT PRIMARY KEY,
      vendor_id TEXT REFERENCES vendors(id) ON DELETE SET NULL,
      student_id TEXT REFERENCES students(id) ON DELETE SET NULL,
      listing_id TEXT REFERENCES listings(id) ON DELETE SET NULL,
      vendor_name TEXT,
      item_name TEXT,
      item_type TEXT,
      quantity INTEGER NOT NULL DEFAULT 1,
      subtotal NUMERIC(12, 2) NOT NULL DEFAULT 0,
      service_fee NUMERIC(12, 2) NOT NULL DEFAULT 0,
      total_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
      location TEXT,
      instructions TEXT,
      payment_method TEXT,
      status TEXT NOT NULL DEFAULT 'pending',
      created_at TIMESTAMPTZ DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS reviews (
      id TEXT PRIMARY KEY,
      vendor_id TEXT NOT NULL REFERENCES vendors(id) ON DELETE SET NULL,
      student_id TEXT NOT NULL REFERENCES students(id) ON DELETE SET NULL,
      reviewer_name TEXT NOT NULL,
      rating NUMERIC(3, 2) NOT NULL,
      comment TEXT,
      created_at TIMESTAMPTZ DEFAULT NOW()
    );

    ALTER TABLE vendors DROP COLUMN IF EXISTS type;

    ALTER TABLE vendors DROP COLUMN IF EXISTS top_rated;

    CREATE EXTENSION IF NOT EXISTS pg_trgm;

    CREATE TABLE IF NOT EXISTS password_reset_tokens (
      id BIGSERIAL PRIMARY KEY,
      student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL UNIQUE,
      expires_at TIMESTAMPTZ NOT NULL,
      used_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS idx_password_reset_tokens_student ON password_reset_tokens (student_id);

    ALTER TABLE students
      ADD COLUMN IF NOT EXISTS email_verified BOOLEAN NOT NULL DEFAULT FALSE,
      ADD COLUMN IF NOT EXISTS email_verified_at TIMESTAMPTZ;

    CREATE TABLE IF NOT EXISTS email_verification_tokens (
      id BIGSERIAL PRIMARY KEY,
      student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL UNIQUE,
      expires_at TIMESTAMPTZ NOT NULL,
      used_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS idx_email_verification_tokens_student ON email_verification_tokens (student_id);
    
  `);
}

module.exports = { pool, initDb };