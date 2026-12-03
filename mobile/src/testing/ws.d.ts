// Minimal types for the `ws` client used only by the opt-in live tests (it is already in node_modules via
// Expo's tooling). Declared here so no extra @types package is needed.
declare module 'ws' {
  import type { IncomingMessage, ClientRequest } from 'node:http';
  export default class WebSocketClient {
    constructor(url: string, options?: { headers?: Record<string, string> });
    onopen: ((event: unknown) => void) | null;
    onmessage: ((event: { data: unknown }) => void) | null;
    onclose: ((event: { code?: number }) => void) | null;
    onerror: ((event: unknown) => void) | null;
    on(event: 'open', listener: () => void): this;
    on(event: 'close', listener: (code: number) => void): this;
    on(event: 'message', listener: (data: Buffer | string) => void): this;
    on(event: 'unexpected-response', listener: (request: ClientRequest, response: IncomingMessage) => void): this;
    on(event: 'error', listener: (error: Error) => void): this;
    close(code?: number): void;
  }
}
