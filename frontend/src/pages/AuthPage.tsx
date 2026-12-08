import React, { useState } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";

// Motif décoratif façon code QR (déterministe, 9 × 9)
const QR_ROWS = [
  "111111101", "100000101", "101110101", "101110101", "101110101",
  "100000100", "111111101", "000000010", "110101011",
];

const LabelSpecimen: React.FC = () => (
  <div className="relative mx-auto w-full max-w-sm" aria-hidden="true">
    <div className="absolute inset-0 translate-x-4 translate-y-4 rotate-2 rounded-lg bg-white/10" />
    <div className="relative -rotate-2 overflow-hidden rounded-lg bg-white shadow-2xl">
      <div className="flex">
        <div className="w-2 shrink-0 bg-accent" />
        <div className="flex-1 p-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="font-mono text-xs text-muted">Agence Centrale</p>
              <p className="mt-1 text-xl font-bold leading-tight text-primary">Dossiers de crédit</p>
            </div>
            <svg width="54" height="54" viewBox="0 0 9 9" shapeRendering="crispEdges" className="shrink-0">
              {QR_ROWS.flatMap((row, y) =>
                row.split("").map((c, x) => (c === "1" ? <rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" fill="rgb(26 26 46)" /> : null))
              )}
            </svg>
          </div>
          <dl className="mt-5 grid grid-cols-3 gap-3 border-t border-border pt-4 font-mono text-xs">
            <div><dt className="text-muted">Boîte</dt><dd className="mt-0.5 text-base font-bold text-primary">001/2023</dd></div>
            <div><dt className="text-muted">Année</dt><dd className="mt-0.5 text-base font-bold text-primary">2023</dd></div>
            <div><dt className="text-muted">Dossiers</dt><dd className="mt-0.5 text-base font-bold text-primary">27</dd></div>
          </dl>
        </div>
      </div>
    </div>
  </div>
);

const AuthPage: React.FC<{ mode: "login" | "register" }> = ({ mode }) => {
  const isLogin = mode === "login";
  const { user, login, register } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [nom, setNom] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const registrationSuccess = location.state?.registered;

  if (user) return <Navigate to="/" replace />;

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError("");
    setLoading(true);
    try {
      if (isLogin) {
        await login(email, password);
        navigate(location.state?.from?.pathname || "/", { replace: true });
      } else {
        await register(nom, email, password);
        navigate("/connexion", { replace: true, state: { registered: true } });
      }
    } catch (err: any) {
      setError(err.response?.data?.message || "Une erreur est survenue. Réessayez.");
    } finally {
      setLoading(false);
    }
  };

  const labelCls = "block text-sm font-medium text-primary mb-1.5";
  const fieldCls = "ui-field !min-h-12 !font-sans !text-base";

  return (
    <div className="min-h-screen bg-background lg:grid lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
      {/* Panneau de marque */}
      <aside className="relative hidden overflow-hidden bg-primary text-white lg:flex lg:flex-col lg:justify-between lg:p-14">
        <div
          className="pointer-events-none absolute inset-0 opacity-[0.07]"
          style={{
            backgroundImage: "linear-gradient(rgb(255 255 255) 1px, transparent 1px), linear-gradient(90deg, rgb(255 255 255) 1px, transparent 1px)",
            backgroundSize: "48px 48px",
          }}
        />
        <div className="relative flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-accent font-mono text-base font-bold shadow-md">ÉT</div>
          <span className="text-xl font-bold tracking-tight">Étiquettes</span>
        </div>

        <div className="relative">
          <LabelSpecimen />
        </div>

        <div className="relative max-w-md">
          <h2 className="text-3xl font-bold leading-tight tracking-tight">Chaque boîte d’archives, identifiée en quelques clics.</h2>
          <p className="mt-3 text-base text-white/70">
            Importez vos fichiers Excel, vérifiez le contenu des boîtes et imprimez des étiquettes prêtes à coller.
          </p>
        </div>
      </aside>

      {/* Formulaire */}
      <main className="flex min-h-screen items-center justify-center p-6 sm:p-10 lg:min-h-0">
        <div className="w-full max-w-md">
          <div className="mb-8 flex items-center gap-3 lg:hidden">
            <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-accent font-mono text-base font-bold text-white shadow-md">ÉT</div>
            <span className="text-xl font-bold tracking-tight text-primary">Étiquettes</span>
          </div>

          <h1 className="text-3xl font-bold tracking-tight text-primary">{isLogin ? "Bon retour" : "Créer un compte"}</h1>
          <p className="mt-2 text-base text-muted">
            {isLogin ? "Connectez-vous pour gérer les étiquettes d’archives." : "Renseignez vos informations pour accéder à l’application."}
          </p>

          <form onSubmit={submit} className="mt-8 space-y-5">
            {registrationSuccess && isLogin && (
              <p role="status" className="rounded border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-800">
                Compte créé. Connectez-vous pour continuer.
              </p>
            )}

            {!isLogin && (
              <div>
                <label htmlFor="auth-nom" className={labelCls}>Nom complet</label>
                <input id="auth-nom" required autoComplete="name" value={nom} onChange={(e) => setNom(e.target.value)} className={fieldCls} placeholder="Prénom et nom" />
              </div>
            )}

            <div>
              <label htmlFor="auth-email" className={labelCls}>Adresse e-mail</label>
              <input id="auth-email" required type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className={fieldCls} placeholder="nom@organisation.com" />
            </div>

            <div>
              <label htmlFor="auth-password" className={labelCls}>Mot de passe</label>
              <div className="relative">
                <input
                  id="auth-password"
                  required
                  minLength={8}
                  type={showPassword ? "text" : "password"}
                  autoComplete={isLogin ? "current-password" : "new-password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className={`${fieldCls} !pr-24`}
                  placeholder="Au moins 8 caractères"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-pressed={showPassword}
                  className="absolute inset-y-0 right-0 rounded-r px-4 text-sm font-medium text-muted transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/30"
                >
                  {showPassword ? "Masquer" : "Afficher"}
                </button>
              </div>
            </div>

            {error && (
              <p role="alert" className="rounded border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>
            )}

            <button disabled={loading} className="ui-button ui-button-primary ui-button-block ui-button-lg !min-h-12 !text-base">
              {loading ? "Patientez…" : isLogin ? "Se connecter" : "Créer mon compte"}
            </button>
          </form>

          <p className="mt-8 text-sm text-muted">
            {isLogin ? "Vous n’avez pas encore de compte ?" : "Vous avez déjà un compte ?"}{" "}
            <Link className="font-medium text-accent hover:underline" to={isLogin ? "/inscription" : "/connexion"}>
              {isLogin ? "Créer un compte" : "Se connecter"}
            </Link>
          </p>
        </div>
      </main>
    </div>
  );
};

export default AuthPage;
