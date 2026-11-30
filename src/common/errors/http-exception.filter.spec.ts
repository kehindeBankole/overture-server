import {
  Controller,
  Get,
  HttpStatus,
  NotFoundException,
  type INestApplication,
} from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppException } from './app.exception.js';
import { ErrorCode } from './error-code.js';
import { HttpExceptionFilter } from './http-exception.filter.js';

// Routes that throw each kind of error, so the real filter handles real requests.
@Controller()
class ThrowingController {
  @Get('app-exception')
  appException() {
    throw new AppException(
      HttpStatus.FORBIDDEN,
      ErrorCode.UNDER_18,
      'Too young',
    );
  }

  @Get('nest-exception')
  nestException() {
    throw new NotFoundException('Profile not found');
  }

  @Get('unknown-error')
  unknownError() {
    throw new Error('connection to db-prod-1 refused');
  }
}

describe('HttpExceptionFilter', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [ThrowingController],
      providers: [{ provide: APP_FILTER, useClass: HttpExceptionFilter }],
    }).compile();
    app = moduleRef.createNestApplication({ logger: false }); // the 500 test logs on purpose
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('keeps the code of an AppException', async () => {
    const res = await request(app.getHttpServer())
      .get('/app-exception')
      .expect(403);
    expect(res.body).toEqual({
      statusCode: 403,
      code: 'UNDER_18',
      message: 'Too young',
    });
  });

  it('gives a plain Nest exception a fallback code', async () => {
    const res = await request(app.getHttpServer())
      .get('/nest-exception')
      .expect(404);
    expect(res.body).toEqual({
      statusCode: 404,
      code: 'NOT_FOUND',
      message: 'Profile not found',
    });
  });

  it('turns an unknown error into a generic 500 without leaking details', async () => {
    const res = await request(app.getHttpServer())
      .get('/unknown-error')
      .expect(500);
    expect(res.body).toEqual({
      statusCode: 500,
      code: 'INTERNAL',
      message: 'Something went wrong',
    });
  });
});
