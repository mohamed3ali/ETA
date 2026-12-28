import { Entity, Column, ManyToOne, JoinColumn, Index } from 'typeorm';
import { BaseEntity } from '../../common/entities/BaseEntity';
import { BulkImportBatch } from './bulk-import-batch.entity';

export enum ImportRowStatus {
  VALID = 'valid',
  ERROR = 'error',
  SUBMITTED = 'submitted',
  FAILED = 'failed',
}

export interface NormalizedImportRow {
  externalRef?: string;
  customerName: string;
  customerTaxId?: string;
  customerPhone?: string;
  issueDate: string; // YYYY-MM-DD
  description: string;
  etaItemCode?: string;
  quantity: number;
  unitPrice: number;
  discount: number;
  taxRate: number;
  currency: string;
}

@Entity({ name: 'bulk_import_rows' })
@Index(['batchId', 'rowIndex'])
export class BulkImportRow extends BaseEntity {
  @Column({ type: 'char', length: 36 })
  batchId!: string;

  @Column({ type: 'char', length: 36 })
  companyId!: string;

  @Column({ type: 'int' })
  rowIndex!: number;

  @Column({ type: 'json' })
  rawData!: Record<string, unknown>;

  @Column({ type: 'json' })
  normalizedData!: NormalizedImportRow;

  @Column({ type: 'json' })
  errors!: string[];

  @Column({ type: 'enum', enum: ImportRowStatus, default: ImportRowStatus.VALID })
  status!: ImportRowStatus;

  @Column({ type: 'char', length: 36, nullable: true })
  invoiceId!: string | null;

  @Column({ type: 'varchar', length: 500, nullable: true })
  submissionError!: string | null;

  @ManyToOne(() => BulkImportBatch, (b) => b.rows, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'batchId' })
  batch!: BulkImportBatch;
}
