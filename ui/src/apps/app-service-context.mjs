import { MOSS_HOME } from '../moss-home.mjs';
import { mossLog } from '../log-ipc.mjs';
import { createAppServiceStorage } from './app-service-storage.mjs';
import { createLegacyAppServiceUpgrade } from './legacy-app-service-upgrade.mjs';

export const appServiceStorage = createAppServiceStorage({
  mossHome: MOSS_HOME,
  onInvalidActivation: (appId, code) => mossLog('error', 'app-service', 'Unable to read connector activation', { appId, code }),
});
export const legacyUpgrade = createLegacyAppServiceUpgrade({ mossHome: MOSS_HOME, storage: appServiceStorage });
