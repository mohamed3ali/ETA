import { Entity, Column, Index, ManyToOne, JoinColumn } from 'typeorm';
import { BaseEntity } from '../../common/entities/BaseEntity';
import { Branch } from '../branches/branch.entity';

@Entity({ name: 'pos_devices' })
@Index(['companyId', 'posSerial'], { unique: true })
export class PosDevice extends BaseEntity {
  @Column({ type: 'char', length: 36 })
  companyId!: string;

  @Column({ type: 'char', length: 36, nullable: true })
  branchId!: string | null;

  @Column({ type: 'varchar', length: 120 })
  name!: string;

  @Column({ type: 'varchar', length: 100 })
  posSerial!: string;

  @Column({ type: 'varchar', length: 60, default: 'Windows 11' })
  posOsVersion!: string;

  @Column({ type: 'varchar', length: 80, default: 'Mofawtar-POS-Web' })
  posModelFramework!: string;

  @Column({ type: 'varchar', length: 120, nullable: true })
  clientId!: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  clientSecret!: string | null;

  @Column({ type: 'boolean', default: true })
  isActive!: boolean;

  @Column({ type: 'datetime', nullable: true })
  lastSyncAt!: Date | null;

  @ManyToOne(() => Branch, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'branchId' })
  branch!: Branch | null;
}
