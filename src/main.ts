import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { AppModule } from './app.module';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule);

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  app.enableCors({ origin: process.env.CORS_ORIGIN || 'http://localhost:4200' });

  const port = parseInt(process.env.PORT || '3800', 10);
  await app.listen(port);
  console.log(`cc-email-receiver running on port ${port}`);
}

bootstrap().catch((err) => {
  console.error('Failed to start cc-email-receiver', err);
  process.exit(1);
});
