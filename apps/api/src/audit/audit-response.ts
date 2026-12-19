import type { Response } from 'express';

export function writeResponseChunk(response: Response, chunk: string): Promise<void> {
  return new Promise((resolve, reject) => {
    if (response.writableEnded || response.destroyed) {
      reject(new ClientDisconnectedError());
      return;
    }

    const canContinue = response.write(chunk);
    if (canContinue) {
      resolve();
      return;
    }

    const onDrain = () => {
      cleanup();
      resolve();
    };
    const onClose = () => {
      cleanup();
      reject(new ClientDisconnectedError());
    };
    const onError = (err: Error) => {
      cleanup();
      reject(err);
    };
    const cleanup = () => {
      response.off('drain', onDrain);
      response.off('close', onClose);
      response.off('error', onError);
    };

    response.once('drain', onDrain);
    response.once('close', onClose);
    response.once('error', onError);
  });
}

export class ClientDisconnectedError extends Error {
  constructor() {
    super('Client disconnected');
    this.name = 'ClientDisconnectedError';
  }
}
