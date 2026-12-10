import { ServiceUnavailableException } from '@nestjs/common';

export const SERVER_NOT_CONFIGURED_MESSAGE = 'КриптоАРМ Server не настроен';

export class ServerNotConfiguredException extends ServiceUnavailableException {
  constructor() {
    super(SERVER_NOT_CONFIGURED_MESSAGE);
  }
}
