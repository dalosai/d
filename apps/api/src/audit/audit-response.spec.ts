import { EventEmitter } from 'node:events';
import type { Response } from 'express';
import { ClientDisconnectedError, writeResponseChunk } from './audit-response';

function mockResponse(): Response & EventEmitter {
  const emitter = new EventEmitter();
  return Object.assign(emitter, {
    writableEnded: false,
    destroyed: false,
    write(chunk: string) {
      emitter.emit('write', chunk);
      return (emitter as EventEmitter & { _canWrite?: boolean })._canWrite ?? true;
    },
  }) as unknown as Response & EventEmitter;
}

describe('writeResponseChunk', () => {
  it('waits for drain when the socket buffer is full', async () => {
    const response = mockResponse();
    (response as EventEmitter & { _canWrite?: boolean })._canWrite = false;

    const pending = writeResponseChunk(response, 'chunk-a');
    expect(response.listenerCount('drain')).toBe(1);

    (response as EventEmitter & { _canWrite?: boolean })._canWrite = true;
    response.emit('drain');

    await expect(pending).resolves.toBeUndefined();
    expect(response.listenerCount('drain')).toBe(0);
  });

  it('rejects when the client disconnects before drain', async () => {
    const response = mockResponse();
    (response as EventEmitter & { _canWrite?: boolean })._canWrite = false;

    const pending = writeResponseChunk(response, 'chunk-a');
    response.emit('close');

    await expect(pending).rejects.toBeInstanceOf(ClientDisconnectedError);
    expect(response.listenerCount('drain')).toBe(0);
    expect(response.listenerCount('close')).toBe(0);
  });
});
