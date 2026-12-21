import { describe, expect, it } from 'vitest';
import { resolvePgPoolConfig } from '../src/db/index.js';

describe('resolvePgPoolConfig', () => {
  it('uses discrete credentials for Docker/Postgres passwords containing @ or #', () => {
    const config = resolvePgPoolConfig({
      DATABASE_URL: 'postgresql://smart_guide:@Pol2026#@postgres:802/smart_guide',
      POSTGRES_HOST: 'postgres',
      POSTGRES_PORT: 5432,
      POSTGRES_USER: 'smart_guide',
      POSTGRES_PASSWORD: '@Pol2026#',
      POSTGRES_DB: 'smart_guide',
    });

    expect(config.connectionString).toBeUndefined();
    expect(config.host).toBe('postgres');
    expect(config.port).toBe(5432);
    expect(config.user).toBe('smart_guide');
    expect(config.password).toBe('@Pol2026#');
    expect(config.database).toBe('smart_guide');
  });

  it('falls back to connectionString when external DATABASE_URL points to managed DB', () => {
    const externalUrl = 'postgresql://dbuser:secret@db.managed.example.com:5432/prod';
    const config = resolvePgPoolConfig({
      DATABASE_URL: externalUrl,
      POSTGRES_HOST: 'localhost',
      POSTGRES_PORT: 5432,
      POSTGRES_USER: 'smart_guide',
      POSTGRES_PASSWORD: '',
      POSTGRES_DB: 'smart_guide',
    });

    expect(config.connectionString).toBe(externalUrl);
    expect(config.host).toBeUndefined();
  });

  it('accepts a plain DATABASE_URL string directly', () => {
    const url = 'postgresql://user:pass@localhost:5432/smart_guide';
    const config = resolvePgPoolConfig(url);

    expect(config.connectionString).toBe(url);
  });
});
