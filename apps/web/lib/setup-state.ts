/** Whether server start-up (migrations, admin account) has finished: instrumentation-node.ts sets it, /api/health reads it. */
export type SetupState = { status: 'pending' } | { status: 'ok' } | { status: 'failed'; error: string };

const shared = globalThis as typeof globalThis & { __opendockSetup?: SetupState };

export const setupState = (): SetupState => shared.__opendockSetup ?? { status: 'pending' };

export function setSetupState(state: SetupState) {
  shared.__opendockSetup = state;
}
