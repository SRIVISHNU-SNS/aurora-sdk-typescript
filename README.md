<img src="docs/aurora.png" alt="Aurora" width="72">

# Aurora TypeScript SDK

[![CI](https://github.com/aurorax-inc/aurora-sdk-typescript/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/aurorax-inc/aurora-sdk-typescript/actions/workflows/ci.yml?query=branch%3Amain) ![Node.js 20.3+](docs/node-version.png) ![Bun supported](docs/bun-runtime.png) [![Effect 3](docs/effect-version.png)](docs/usage.md#effect) [![License: Apache 2.0](https://img.shields.io/badge/license-Apache--2.0-blue)](https://github.com/aurorax-inc/aurora-sdk-typescript/blob/main/LICENSE)

TypeScript client for the Aurora REST API on Node.js and Bun, with optional Effect integration. Create requests, track their progress, and retrieve call results.

## Installation

Build the package from source:

```sh
git clone https://github.com/aurorax-inc/aurora-sdk-typescript.git
cd aurora-sdk-typescript
npm ci
npm pack
```

From your application directory, run `npm install /path/to/aurorax-sdk-0.1.0.tgz` or `bun add /path/to/aurorax-sdk-0.1.0.tgz`.

## Quick start

Set `AURORA_API_KEY` to your project key. List up to five requests:

```ts
import { Aurora } from "@aurorax/sdk";

const client = new Aurora();
const page = await client.listRequests({ limit: 5 });
for (const request of page.requests) {
  console.log(request.request_id, request.status);
}
```

## Documentation

- [SDK guide](docs/usage.md) — create requests, paginate results, handle errors, and configure retries.
- [Aurora API reference](https://sdk.aurorax.co/docs/api-reference/introduction) — endpoints, request bodies, and responses.
