import { Entity, Column, Index, OneToMany } from 'typeorm';
import { BaseEntity } from '../../common/entities/BaseEntity';
import { BulkImportRow } from './bulk-import-row.entity';

export enum ImportPlatform {
  GENERIC = 'generic',
  SHOPIFY = 'shopify',
  AMAZON = 'amazon',
  NOON = 'noon',
  EASYORDERS = 'easyorders',
  CLINIC = 'clinic',
  SCHOOL = 'school',
}

export enum ImportBatchStatus {
  STAGING = 'staging',
  SUBMITTED = 'submitted',
  PARTIAL = 'partial',
}

@Entity({ name: 'bulk_import_batches' })
@Index(['companyId', 'createdAt'])
export class BulkImportBatch extends BaseEntity {
  @Column({ type: 'char', length: 36 })
  companyId!: string;

  @Column({ type: 'char', length: 36 })
  userId!: string;

  @Column({ type: 'varchar', length: 255 })
  fileName!: string;

  @Column({ type: 'enum', enum: ImportPlatform, default: ImportPlatform.GENERIC })
  sourcePlatform!: ImportPlatform;

  @Column({ type: 'enum', enum: ['i', 'r'], default: 'r' })
  documentType!: 'i' | 'r';

  @Column({ type: 'int', default: 0 })
  totalRows!: number;

  @Column({ type: 'int', default: 0 })
  validRows!: number;

  @Column({ type: 'int', default: 0 })
  errorRows!: number;

  @Column({ type: 'int', default: 0 })
  submittedRows!: number;

  @Column({ type: 'enum', enum: ImportBatchStatus, default: ImportBatchStatus.STAGING })
  status!: ImportBatchStatus;

  @OneToMany(() => BulkImportRow, (r) => r.batch, { cascade: true })
  rows!: BulkImportRow[];
}
