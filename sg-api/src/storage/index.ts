import type { AppEnv } from '../config/env.js';
import { AzureStorageConnector } from './azure.connector.js';
import { LocalStorageConnector } from './local.connector.js';
import { S3StorageConnector } from './s3.connector.js';
import { SharePointStorageConnector } from './sharepoint.connector.js';
import type { StorageConnector } from './types.js';

export * from './azure.connector.js';
export * from './local.connector.js';
export * from './s3.connector.js';
export * from './sharepoint.connector.js';
export * from './types.js';

/**
 * Instantiates the configured StorageConnector (`local` | `s3` | `azure` | `sharepoint`) from validated env.
 */
export function createStorageConnector(env: AppEnv): StorageConnector {
  switch (env.STORAGE_DRIVER) {
    case 'local':
      return new LocalStorageConnector(env.LOCAL_STORAGE_PATH);

    case 's3': {
      if (!env.S3_BUCKET || !env.S3_ACCESS_KEY_ID || !env.S3_SECRET_ACCESS_KEY) {
        throw new Error('Missing required S3 storage configuration');
      }
      return new S3StorageConnector({
        bucket: env.S3_BUCKET,
        region: env.S3_REGION,
        accessKeyId: env.S3_ACCESS_KEY_ID,
        secretAccessKey: env.S3_SECRET_ACCESS_KEY,
        ...(env.S3_ENDPOINT ? { endpoint: env.S3_ENDPOINT } : {}),
        forcePathStyle: env.S3_FORCE_PATH_STYLE,
      });
    }

    case 'azure':
      return new AzureStorageConnector({
        containerName: env.AZURE_STORAGE_CONTAINER,
        ...(env.AZURE_STORAGE_CONNECTION_STRING
          ? { connectionString: env.AZURE_STORAGE_CONNECTION_STRING }
          : {}),
        ...(env.AZURE_STORAGE_ACCOUNT_NAME
          ? { accountName: env.AZURE_STORAGE_ACCOUNT_NAME }
          : {}),
        ...(env.AZURE_STORAGE_ACCOUNT_KEY
          ? { accountKey: env.AZURE_STORAGE_ACCOUNT_KEY }
          : {}),
      });

    case 'sharepoint': {
      if (!env.SHAREPOINT_TENANT_ID || !env.SHAREPOINT_CLIENT_ID || !env.SHAREPOINT_CLIENT_SECRET) {
        throw new Error('Missing required SharePoint storage configuration');
      }
      return new SharePointStorageConnector({
        tenantId: env.SHAREPOINT_TENANT_ID,
        clientId: env.SHAREPOINT_CLIENT_ID,
        clientSecret: env.SHAREPOINT_CLIENT_SECRET,
        driveName: env.SHAREPOINT_DRIVE_NAME,
        ...(env.SHAREPOINT_SITE_URL ? { siteUrl: env.SHAREPOINT_SITE_URL } : {}),
        ...(env.SHAREPOINT_SITE_ID ? { siteId: env.SHAREPOINT_SITE_ID } : {}),
        ...(env.SHAREPOINT_DRIVE_ID ? { driveId: env.SHAREPOINT_DRIVE_ID } : {}),
      });
    }
  }
}
