import { Entity, Column, Index, ManyToOne, JoinColumn } from 'typeorm';
import { BaseEntity } from '../../common/entities/BaseEntity';
import { Company } from '../companies/company.entity';

export enum ClientDocCategory {
  COMMERCIAL_REGISTER = 'commercial_register',
  TAX_CARD = 'tax_card',
  VAT_CERT = 'vat_cert',
  POA = 'poa',
  ESEAL = 'eseal',
  OTHER = 'other',
}

@Entity({ name: 'client_documents' })
@Index(['companyId', 'expiryDate'])
export class ClientDocument extends BaseEntity {
  @Column({ type: 'char', length: 36 })
  companyId!: string;

  @Column({ type: 'varchar', length: 200 })
  title!: string;

  @Column({ type: 'enum', enum: ClientDocCategory, default: ClientDocCategory.OTHER })
  category!: ClientDocCategory;

  @Column({ type: 'varchar', length: 100, nullable: true })
  documentNumber!: string | null;

  @Column({ type: 'date', nullable: true })
  issueDate!: string | null;

  @Column({ type: 'date', nullable: true })
  expiryDate!: string | null;

  @Column({ type: 'text', nullable: true })
  notes!: string | null;

  @ManyToOne(() => Company, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'companyId' })
  company!: Company;
}
