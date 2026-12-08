import { ApiClient, ApiError } from '../src/data/api';

describe('ApiClient', () => {
  const realFetch = globalThis.fetch;
  afterEach(() => { globalThis.fetch = realFetch; });

  it('calls the global fetch unbound, as browsers require', async () => {
    // Browser semantics: fetch throws if `this` is not the global object.
    globalThis.fetch = function (this: unknown, url: RequestInfo | URL) {
      if (this !== undefined && this !== globalThis) return Promise.reject(new TypeError('Illegal invocation'));
      return Promise.resolve(new Response(JSON.stringify({ url: String(url) }), { status: 200 }));
    };
    const api = new ApiClient('http://api');
    await expect(api.appConfig()).resolves.toEqual({ url: 'http://api/app-config' });
  });

  it('maps error responses to ApiError with the server code', async () => {
    const api = new ApiClient('http://api', () => Promise.resolve(new Response(JSON.stringify({ code: 'invalid_key' }), { status: 400 })));
    await expect(api.quote('NSE:X')).rejects.toEqual(new ApiError(400, 'invalid_key'));
  });
});
