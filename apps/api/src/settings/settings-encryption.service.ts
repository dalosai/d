import { Injectable } from '@nestjs/common';
import { AppConfigService } from '../config/app-config.service';
import {
  decryptSettingValue,
  encryptSettingValue,
  hashSettingSecretValue,
  resolveSettingsEncryptionKey,
} from './settings-encryption';

@Injectable()
export class SettingsEncryptionService {
  private readonly key: Buffer;

  constructor(config: AppConfigService) {
    this.key = resolveSettingsEncryptionKey(
      config.env.SETTINGS_ENCRYPTION_KEY,
      config.env.NODE_ENV,
    );
  }

  encryptSecret(plaintext: string): string {
    return encryptSettingValue(plaintext, this.key);
  }

  decryptSecret(stored: string): string {
    return decryptSettingValue(stored, this.key);
  }

  hashSecretForAudit(plaintext: string): string {
    return hashSettingSecretValue(plaintext, this.key);
  }
}
