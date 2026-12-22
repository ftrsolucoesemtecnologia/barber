import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  User,
} from 'firebase/auth';
import { doc, getDoc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import { INDIVIDUAL_TENANT_ID } from './data/defaultState';
import { AccessSessionInfo } from './types/barber';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export const BOOTSTRAP_MASTER_EMAILS = [
  'ftrsolucoesemtecnologia@gmail.com',
  'fernandobatistasena@gmail.com',
] as const;

export const OWNER_ADMIN_EMAIL = 'ftrsolucoesemtecnologia@gmail.com';

export function isBootstrapMasterEmail(email?: string | null): boolean {
  const clean = String(email || '').trim().toLowerCase();
  return (BOOTSTRAP_MASTER_EMAILS as readonly string[]).includes(clean);
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
void testConnection();

export async function signInWithGoogleAdmin(): Promise<User> {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  const result = await signInWithPopup(auth, provider);
  return result.user;
}

export async function signOutFirebase(): Promise<void> {
  await signOut(auth);
}

export type AccessResolutionResult =
  | { status: 'granted'; session: AccessSessionInfo }
  | { status: 'new_user'; email: string; displayName: string }
  | { status: 'suspended'; reason: string }
  | { status: 'unverified' };

export async function resolveDetailedFirebaseAccess(
  user: User | null
): Promise<AccessResolutionResult> {
  if (!user || !user.emailVerified || !user.email) {
    return { status: 'unverified' };
  }
  const emailLower = user.email.trim().toLowerCase();

  if (isBootstrapMasterEmail(emailLower)) {
    return {
      status: 'granted',
      session: {
        role: 'master',
        companyId: INDIVIDUAL_TENANT_ID,
        companyName: 'Meu Ambiente Pessoal (Master)',
        email: emailLower,
        name: user.displayName || 'Proprietário Master',
      },
    };
  }

  try {
    const masterDoc = await getDoc(doc(db, 'platform_masters', emailLower));
    if (masterDoc.exists()) {
      const m = masterDoc.data();
      if (m.active !== true) {
        return {
          status: 'suspended',
          reason: 'Seu acesso de Administrador Master da plataforma foi suspenso.',
        };
      }
      return {
        status: 'granted',
        session: {
          role: 'master',
          companyId: INDIVIDUAL_TENANT_ID,
          companyName: 'Meu Ambiente Pessoal (Master)',
          email: emailLower,
          name: String(m.name || user.displayName || 'Master da Plataforma'),
        },
      };
    }

    const accessDoc = await getDoc(doc(db, 'access_users', emailLower));
    if (accessDoc.exists()) {
      const d = accessDoc.data();
      if (d.suspended === true) {
        return {
          status: 'suspended',
          reason: 'Seu acesso foi suspenso pelo administrador.',
        };
      }

      const companyId = String(d.companyId || INDIVIDUAL_TENANT_ID);
      let resolvedCompanyName = String(d.companyName || 'Empresa');
      if (companyId !== INDIVIDUAL_TENANT_ID) {
        const companySnap = await getDoc(doc(db, 'companies', companyId));
        if (companySnap.exists()) {
          const cd = companySnap.data();
          if (cd.suspended === true) {
            return {
              status: 'suspended',
              reason: 'O ambiente desta empresa está suspenso. Entre em contato com o suporte.',
            };
          }
          if (typeof cd.name === 'string' && cd.name.trim()) {
            resolvedCompanyName = cd.name.trim();
          }
        }
      }

      return {
        status: 'granted',
        session: {
          role: d.role === 'principal' ? 'principal' : 'secundario',
          companyId,
          companyName: resolvedCompanyName,
          email: emailLower,
          name: String(d.name || user.displayName || emailLower),
        },
      };
    }

    const legacyAdminDoc = await getDoc(doc(db, 'admins', user.uid));
    if (legacyAdminDoc.exists()) {
      return {
        status: 'granted',
        session: {
          role: 'secundario',
          companyId: INDIVIDUAL_TENANT_ID,
          companyName: 'Meu Ambiente Pessoal',
          email: emailLower,
          name: user.displayName || emailLower,
        },
      };
    }

    return {
      status: 'new_user',
      email: emailLower,
      displayName: user.displayName || emailLower.split('@')[0],
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `access_users/${emailLower}`);
  }
}

export async function resolveFirebaseAccess(
  user: User | null
): Promise<AccessSessionInfo | null> {
  const res = await resolveDetailedFirebaseAccess(user);
  return res.status === 'granted' ? res.session : null;
}

export async function checkIsFirebaseAdmin(user: User | null): Promise<boolean> {
  const access = await resolveFirebaseAccess(user);
  return access !== null;
}

export function getSlotDocId(barberId: string, date: string, time: string): string {
  return `${barberId}_${date}_${time.replace(':', '-')}`;
}
