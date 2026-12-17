import { execSync } from 'child_process';

export default async function () {
  const url = process.env.TEST_DATABASE_URL ?? 'postgresql://postgres:postgres@localhost:5432/depannage_test?schema=public';
  execSync('npx prisma migrate reset --force --skip-seed --skip-generate', { env: { ...process.env, DATABASE_URL: url }, stdio: 'ignore' });
}
