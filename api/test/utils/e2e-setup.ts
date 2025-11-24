import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getConnectionToken } from '@nestjs/mongoose';
import { Connection } from 'mongoose';
import { AppModule } from '../../src/app.module';
import { applyGlobalValidationPipes } from '../helpers/app-setup';

export interface E2eTestContext {
  app: INestApplication;
  connection: Connection;
}

export async function setupE2eApp(): Promise<E2eTestContext> {
  if (!process.env.MONGODB_URI) {
    throw new Error('MONGODB_URI must be set for E2E tests');
  }

  const moduleFixture: TestingModule = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();

  const app = moduleFixture.createNestApplication();
  applyGlobalValidationPipes(app);
  await app.init();

  const connection = app.get<Connection>(getConnectionToken());
  await connection.dropDatabase();

  return { app, connection };
}
