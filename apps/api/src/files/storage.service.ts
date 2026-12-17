import { Global, Injectable, Module } from '@nestjs/common';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { PrismaService } from '../prisma.service.js';

/**
 * StorageService (PRD §3): files stored outside the web root under random names, behind one
 * interface so S3 / NGC / Vercel Blob can be added later without touching callers.
 * Drivers: "local" (./storage, development) and "database" (FileBlob table; default on Vercel, D32).
 */
export interface StorageDriver {
  put(key: string, data: Buffer): Promise<void>;
  get(key: string): Promise<Buffer>;
  delete(key: string): Promise<void>;
}

class LocalDriver implements StorageDriver {
  constructor(private readonly root: string) {}
  private file(key: string) {
    if (!/^[\w-]+$/.test(key)) throw new Error('Invalid storage key');
    return path.join(this.root, key);
  }
  async put(key: string, data: Buffer) {
    await mkdir(this.root, { recursive: true });
    await writeFile(this.file(key), data);
  }
  get(key: string) {
    return readFile(this.file(key));
  }
  async delete(key: string) {
    await rm(this.file(key), { force: true });
  }
}

class DatabaseDriver implements StorageDriver {
  constructor(private readonly prisma: PrismaService) {}
  async put(key: string, data: Buffer) {
    await this.prisma.fileBlob.create({ data: { storedName: key, data: new Uint8Array(data) } });
  }
  async get(key: string) {
    const row = await this.prisma.fileBlob.findUniqueOrThrow({ where: { storedName: key } });
    return Buffer.from(row.data);
  }
  async delete(key: string) {
    await this.prisma.fileBlob.deleteMany({ where: { storedName: key } });
  }
}

@Injectable()
export class StorageService implements StorageDriver {
  private readonly driver: StorageDriver;

  constructor(prisma: PrismaService) {
    const choice = process.env.STORAGE_DRIVER || (process.env.VERCEL ? 'database' : 'local');
    this.driver = choice === 'local' ? new LocalDriver(path.resolve(process.env.STORAGE_DIR || 'storage')) : new DatabaseDriver(prisma);
  }

  put(key: string, data: Buffer) {
    return this.driver.put(key, data);
  }
  get(key: string) {
    return this.driver.get(key);
  }
  delete(key: string) {
    return this.driver.delete(key);
  }
}

@Global()
@Module({ providers: [StorageService], exports: [StorageService] })
export class StorageModule {}
