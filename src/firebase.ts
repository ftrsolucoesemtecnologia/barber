import { initializeApp } from 'firebase/app';
import {
  ConfirmationResult,
  getAuth,
  GoogleAuthProvider,
  linkWithPhoneNumber,
  RecaptchaVerifier,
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

export function formatBrazilianPhoneE164(phoneRaw: string): string | null {
  const digits = String(phoneRaw || '').replace(/\D/g, '');
  if (!digits) return null;
  if (digits.startsWith('55') && (digits.length === 12 || digits.length === 13)) {
    return `+${digits}`;
  }
  if (digits.length === 10 || digits.length === 11) {
    return `+55${digits}`;
  }
  return null;
}

export function getFirebasePhoneNumber(): string | null {
  return auth.currentUser?.phoneNumber ?? null;
}

export function isFirebasePhoneMatched(phoneRaw: string): boolean {
  const current = auth.currentUser?.phoneNumber;
  const e164 = formatBrazilianPhoneE164(phoneRaw);
  return Boolean(current && e164 && current === e164);
}

export function mapPhoneAuthError(error: unknown): {
  message: string;
  providerNotReady: boolean;
} {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code || '')
      : '';

  switch (code) {
    case 'auth/operation-not-allowed':
      return {
        message:
          'O envio de SMS ainda não está ativado no Firebase Console (projeto ftrsolucoestecnologia → Authentication → Sign-in method → Telefone / Phone). Você pode continuar o cadastro agora e ativar a verificação por SMS depois.',
        providerNotReady: true,
      };
    case 'auth/billing-not-enabled':
      return {
        message:
          'O disparo real de SMS exige plano Blaze ativo no projeto Firebase (ftrsolucoestecnologia) ou números de teste cadastrados em Authentication → Phone. Você pode continuar o cadastro agora.',
        providerNotReady: true,
      };
    case 'auth/quota-exceeded':
      return {
        message:
          'A cota de envio de SMS do projeto Firebase foi atingida no momento. Tente novamente mais tarde ou ajuste o plano no Console.',
        providerNotReady: true,
      };
    case 'auth/unauthorized-domain':
      return {
        message:
          'Este domínio ainda não está autorizado no Firebase Authentication para reCAPTCHA/SMS.',
        providerNotReady: true,
      };
    case 'auth/captcha-check-failed':
      return {
        message:
          'A validação anti-robô (reCAPTCHA) falhou. Verifique se o domínio está autorizado no Firebase e tente novamente.',
        providerNotReady: false,
      };
    case 'auth/invalid-phone-number':
      return {
        message: 'Número inválido. Informe DDD + telefone (ex.: (38) 99999-9999).',
        providerNotReady: false,
      };
    case 'auth/too-many-requests':
      return {
        message:
          'Muitas tentativas de SMS seguidas. Aguarde alguns minutos antes de pedir outro código.',
        providerNotReady: false,
      };
    case 'auth/invalid-verification-code':
      return {
        message: 'Código de 6 dígitos incorreto. Confira o SMS recebido e tente novamente.',
        providerNotReady: false,
      };
    case 'auth/code-expired':
      return {
        message: 'O código expirou. Clique em "Reenviar código" para receber um novo SMS.',
        providerNotReady: false,
      };
    case 'auth/credential-already-in-use':
      return {
        message: 'Este telefone já está vinculado a outra conta Google neste sistema.',
        providerNotReady: false,
      };
    case 'auth/provider-already-linked':
      return {
        message:
          'Sua conta Google já possui um número de telefone verificado vinculado.',
        providerNotReady: false,
      };
    case 'auth/requires-recent-login':
      return {
        message:
          'Por segurança, saia e entre novamente com o Google para vincular e verificar seu telefone.',
        providerNotReady: false,
      };
    case 'auth/network-request-failed':
      return {
        message: 'Sem conexão para enviar o SMS. Verifique sua internet e tente novamente.',
        providerNotReady: false,
      };
    default:
      return {
        message: 'Não foi possível enviar ou validar o SMS agora. Tente novamente.',
        providerNotReady: false,
      };
  }
}

export async function sendPhoneVerificationSms(
  phoneRaw: string,
  containerId: string
): Promise<{ confirmationResult: ConfirmationResult; verifier: RecaptchaVerifier }> {
  const user = auth.currentUser;
  if (!user) {
    throw Object.assign(new Error('No authenticated user'), {
      code: 'auth/requires-recent-login',
    });
  }
  const e164 = formatBrazilianPhoneE164(phoneRaw);
  if (!e164) {
    throw Object.assign(new Error('Invalid Brazilian phone number'), {
      code: 'auth/invalid-phone-number',
    });
  }

  const containerEl = document.getElementById(containerId);
  if (containerEl) {
    containerEl.innerHTML = '';
  }

  const verifier = new RecaptchaVerifier(auth, containerId, {
    size: 'invisible',
  });

  try {
    const confirmationResult = await linkWithPhoneNumber(user, e164, verifier);
    return { confirmationResult, verifier };
  } catch (error) {
    try {
      verifier.clear();
    } catch {
      // ignore cleanup errors
    }
    throw error;
  }
}

export async function confirmPhoneVerificationCode(
  confirmationResult: ConfirmationResult,
  code: string
): Promise<string | null> {
  const cleanCode = String(code || '').replace(/\D/g, '');
  if (cleanCode.length !== 6) {
    throw Object.assign(new Error('Code must have 6 digits'), {
      code: 'auth/invalid-verification-code',
    });
  }
  const credential = await confirmationResult.confirm(cleanCode);
  return credential.user.phoneNumber ?? auth.currentUser?.phoneNumber ?? null;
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
