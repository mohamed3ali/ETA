/**
 * Creates new tables added after initial schema bootstrap.
 * Safe to re-run (CREATE TABLE IF NOT EXISTS).
 *
 * Run: npx tsx src/scripts/bootstrap-new-tables.ts
 */
import 'reflect-metadata';
import mysql from 'mysql2/promise';
import { env } from '../config/env';

const ETA_PORTAL_DOCUMENTS_SQL = `
CREATE TABLE IF NOT EXISTS eta_portal_documents (
  id char(36) NOT NULL,
  created_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deleted_at timestamp NULL DEFAULT NULL,
  companyId char(36) NOT NULL,
  uuid varchar(64) NOT NULL,
  direction enum('Sent','Received') NOT NULL DEFAULT 'Sent',
  submissionUUID varchar(64) NULL,
  longId varchar(64) NULL,
  internalId varchar(64) NULL,
  typeName varchar(16) NULL,
  typeVersionName varchar(16) NULL,
  issuerId varchar(60) NOT NULL,
  issuerName varchar(255) NOT NULL,
  issuerType varchar(8) NULL,
  receiverId varchar(60) NULL,
  receiverName varchar(255) NULL,
  receiverType varchar(8) NULL,
  dateTimeIssued datetime NOT NULL,
  dateTimeReceived datetime NULL,
  totalSales decimal(18,2) NOT NULL DEFAULT 0,
  totalDiscount decimal(18,2) NOT NULL DEFAULT 0,
  netAmount decimal(18,2) NOT NULL DEFAULT 0,
  total decimal(18,2) NOT NULL DEFAULT 0,
  status enum('Valid','Invalid','Rejected','Cancelled','Submitted') NOT NULL DEFAULT 'Valid',
  documentStatusReason varchar(500) NULL,
  publicUrl varchar(500) NULL,
  rawPayload json NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uniq_company_uuid (companyId, uuid),
  KEY idx_portal_company_direction (companyId, direction),
  KEY idx_portal_company_issued (companyId, dateTimeIssued),
  CONSTRAINT fk_portal_doc_company FOREIGN KEY (companyId) REFERENCES companies(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
`;

const EXTRA_TABLES_SQL = [
  `CREATE TABLE IF NOT EXISTS bulk_import_batches (
    id char(36) NOT NULL,
    created_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    deleted_at timestamp NULL DEFAULT NULL,
    companyId char(36) NOT NULL,
    userId char(36) NOT NULL,
    fileName varchar(255) NOT NULL,
    sourcePlatform enum('generic','shopify','amazon','noon','easyorders','clinic','school') NOT NULL DEFAULT 'generic',
    documentType enum('i','r') NOT NULL DEFAULT 'r',
    totalRows int NOT NULL DEFAULT 0,
    validRows int NOT NULL DEFAULT 0,
    errorRows int NOT NULL DEFAULT 0,
    submittedRows int NOT NULL DEFAULT 0,
    status enum('staging','submitted','partial') NOT NULL DEFAULT 'staging',
    PRIMARY KEY (id),
    KEY idx_bulk_batch_company (companyId, created_at)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;`,
  `CREATE TABLE IF NOT EXISTS bulk_import_rows (
    id char(36) NOT NULL,
    created_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    deleted_at timestamp NULL DEFAULT NULL,
    batchId char(36) NOT NULL,
    companyId char(36) NOT NULL,
    rowIndex int NOT NULL,
    rawData json NOT NULL,
    normalizedData json NOT NULL,
    errors json NOT NULL,
    status enum('valid','error','submitted','failed') NOT NULL DEFAULT 'valid',
    invoiceId char(36) NULL,
    submissionError varchar(500) NULL,
    PRIMARY KEY (id),
    KEY idx_bulk_row_batch (batchId, rowIndex),
    CONSTRAINT fk_bulk_row_batch FOREIGN KEY (batchId) REFERENCES bulk_import_batches(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;`,
  `CREATE TABLE IF NOT EXISTS pos_devices (
    id char(36) NOT NULL,
    created_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    deleted_at timestamp NULL DEFAULT NULL,
    companyId char(36) NOT NULL,
    branchId char(36) NULL,
    name varchar(120) NOT NULL,
    posSerial varchar(100) NOT NULL,
    posOsVersion varchar(60) NOT NULL DEFAULT 'Windows 11',
    posModelFramework varchar(80) NOT NULL DEFAULT 'Mofawtar-POS-Web',
    clientId varchar(120) NULL,
    clientSecret varchar(255) NULL,
    isActive tinyint(1) NOT NULL DEFAULT 1,
    lastSyncAt datetime NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uniq_pos_company_serial (companyId, posSerial)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;`,
  `CREATE TABLE IF NOT EXISTS firm_tasks (
    id char(36) NOT NULL,
    created_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    deleted_at timestamp NULL DEFAULT NULL,
    companyId char(36) NOT NULL,
    createdByUserId char(36) NOT NULL,
    assignedToUserId char(36) NULL,
    department enum('tax','documents','followup','portal') NOT NULL DEFAULT 'tax',
    title varchar(255) NOT NULL,
    description text NULL,
    priority enum('low','medium','high','urgent') NOT NULL DEFAULT 'medium',
    status enum('todo','in_progress','done') NOT NULL DEFAULT 'todo',
    dueDate date NULL,
    isAutoGenerated tinyint(1) NOT NULL DEFAULT 0,
    sourceType varchar(40) NOT NULL DEFAULT 'manual',
    PRIMARY KEY (id),
    KEY idx_firm_task_company (companyId, status)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;`,
  `CREATE TABLE IF NOT EXISTS client_documents (
    id char(36) NOT NULL,
    created_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    deleted_at timestamp NULL DEFAULT NULL,
    companyId char(36) NOT NULL,
    title varchar(200) NOT NULL,
    category enum('commercial_register','tax_card','vat_cert','poa','eseal','other') NOT NULL DEFAULT 'other',
    documentNumber varchar(100) NULL,
    issueDate date NULL,
    expiryDate date NULL,
    notes text NULL,
    PRIMARY KEY (id),
    KEY idx_client_doc_company (companyId, expiryDate)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;`,
  `CREATE TABLE IF NOT EXISTS suppliers (
    id char(36) NOT NULL,
    created_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    deleted_at timestamp NULL DEFAULT NULL,
    companyId char(36) NOT NULL,
    name varchar(200) NOT NULL,
    taxRegistrationNumber varchar(60) NULL,
    phone varchar(50) NULL,
    email varchar(180) NULL,
    country varchar(10) NOT NULL DEFAULT 'EG',
    address varchar(300) NULL,
    category varchar(100) NULL,
    notes text NULL,
    PRIMARY KEY (id),
    KEY idx_supplier_company_name (companyId, name)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;`,
];

const main = async () => {
  const conn = await mysql.createConnection({
    host: env.MYSQL_HOST,
    port: env.MYSQL_PORT,
    user: env.MYSQL_USER,
    password: env.MYSQL_PASSWORD,
    database: env.MYSQL_DATABASE,
  });

  console.log('→ Ensuring `eta_portal_documents` table exists…');
  await conn.query(ETA_PORTAL_DOCUMENTS_SQL);
  console.log('  ✓ eta_portal_documents ready');

  for (const sql of EXTRA_TABLES_SQL) {
    await conn.query(sql);
  }
  console.log('  ✓ bulk_import_batches, bulk_import_rows, pos_devices, firm_tasks, client_documents, suppliers ready');

  await conn.end();
  console.log('Done.');
};

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
