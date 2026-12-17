process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? 'postgresql://postgres:postgres@localhost:5432/depannage_test?schema=public';
process.env.REDIS_URL = process.env.TEST_REDIS_URL ?? 'redis://localhost:6379/1';
process.env.STORAGE_DIR = '/tmp/depannage-test-storage';
process.env.STRIPE_SECRET_KEY = '';
process.env.OTP_DEV_ECHO = 'true';
