import jwt from 'jsonwebtoken';

const MIN_SECRET_LENGTH = 32;
const ALGORITHM = 'HS256';
const DURATION = '60d';

const secret = process.env.JWT_SECRET ?? '';
if (secret.length < MIN_SECRET_LENGTH) {
  // Meglio non partire che firmare le sessioni con un segreto indovinabile.
  throw new Error(`JWT_SECRET manca nel file .env o ha meno di ${MIN_SECRET_LENGTH} caratteri`);
}

// Token di sessione dell'app: dice solo chi è l'utente.
export function createSessionToken(userId) {
  return jwt.sign({}, secret, { subject: String(userId), algorithm: ALGORITHM, expiresIn: DURATION });
}

// Middleware delle route protette: accetta "Authorization: Bearer <token>" e mette in req.user.id
// l'id dell'utente. È l'unica fonte da cui una route può sapere chi sta facendo la richiesta:
// gli id nel percorso o nel corpo riguardano sempre altri (amici, bacheche, articoli).
export function requireUser(req, res, next) {
  const [scheme, token] = (req.get('authorization') ?? '').split(' ');
  if (scheme !== 'Bearer' || !token) return res.status(401).json({ error: 'Accesso richiesto' });
  try {
    const { sub } = jwt.verify(token, secret, { algorithms: [ALGORITHM] });
    req.user = { id: Number(sub) };
  } catch {
    return res.status(401).json({ error: 'Sessione scaduta o non valida: accedi di nuovo' });
  }
  next();
}
