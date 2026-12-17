import { NestFactory } from '@nestjs/core';
import { writeFileSync } from 'fs';
import { AppModule } from '../src/app.module';
import { buildOpenApi } from '../src/bootstrap';

/** Génère docs/openapi.json (documentation contractuelle de l'API, §23). */
async function main() {
  process.env.NODE_ENV = 'test';
  const app = await NestFactory.create(AppModule, { logger: false });
  const doc = buildOpenApi(app);
  writeFileSync('../docs/openapi.json', JSON.stringify(doc, null, 2));
  console.log(`OpenAPI : ${Object.keys(doc.paths).length} chemins exportés vers docs/openapi.json`);
  await app.close();
}
main();
