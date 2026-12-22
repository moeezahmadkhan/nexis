import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { AppModule } from './app.module';
import * as express from 'express';
import { join } from 'path';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { BRAND } from './common/brand';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, {
    logger: ['log', 'error', 'warn', 'debug'],
    bodyParser: false, 
  });

  app.use(express.json({ limit: '10mb' }));
  app.use(express.urlencoded({ extended: true, limit: '10mb' }));

  console.log(`ENV: ${process.env.NODE_ENV}`);

  // CORS must be enabled in every environment. It used to live inside the
  // production branch below, which left the dev server with no CORS handler
  // at all: preflight OPTIONS returned 404 and responses carried no
  // Access-Control-Allow-Origin, so a browser on :8080 could not talk to the
  // API on :8000. curl was unaffected, which is why it went unnoticed.
  const staticOrigins = (
    process.env.ALLOWED_ORIGINS ||
    process.env.FRONTEND_URL ||
    'https://nexis.example.com'
  )
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  app.enableCors({
    origin: (origin, callback) => {
      if (!origin) return callback(null, true);
      if (staticOrigins.includes(origin)) return callback(null, true);

      const isLocal = /^https?:\/\/(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)(:\d+)?$/.test(origin);
      if (isLocal) return callback(null, true);

      callback(new Error(`CORS: origin not allowed — ${origin}`));
    },
    credentials: true,
    methods: ['GET', 'HEAD', 'PUT', 'PATCH', 'POST', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  });

  if (process.env.NODE_ENV === 'production') {
    app.setGlobalPrefix('api');
  } else {
    const config = new DocumentBuilder()
      .setTitle(`${BRAND.name} API`)
      .setDescription('API for sectors, sub-sectors, and classification tools')
      .setVersion('1.0.0')
      .addBearerAuth()
      .build();
    const document = SwaggerModule.createDocument(app, config);
    SwaggerModule.setup('swagger-ui', app, document);
    console.log(`📘 Swagger UI: /swagger-ui`);
  }

  app.use('/public', express.static(join(__dirname, '..', 'public')));
  app.useGlobalPipes(new ValidationPipe({ whitelist: true }));
  
  const port = Number(process.env.PORT || 8080);
  const host = '0.0.0.0'; 
  console.log('PORT env:', process.env.PORT, 'Binding host:', host);
  
  await app.listen(port, host);
  console.log(`🚀 Server is running on http://${host}:${port}`);
}

bootstrap();
