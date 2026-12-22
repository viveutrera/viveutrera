import { Link } from 'react-router-dom';
import { Button } from '../../components/ui/Button';
import { FormField } from '../../components/ui/FormField';
import { guideStartPath, publicPath } from '../../lib/routing';

export function MemberLogin() {
  return (
    <main className="login-page host-login-page">
      <section className="login-card" aria-label="Acceso a Socios">
        <div className="login-brand">
          <img src={publicPath('brand/logo-vive-utrera.png')} alt="Vive Utrera" />
          <strong>VIVE UTRERA</strong>
          <span>SOCIOS</span>
        </div>
        <p className="hint">El acceso para socios todavía no está habilitado.</p>
        <FormField label="Correo" name="member-email" type="email" autoComplete="email" disabled />
        <FormField label="Contraseña" name="member-password" type="password" autoComplete="current-password" disabled />
        <Button type="button" disabled>Entrar como socio</Button>
      </section>
      <Link className="login-guide-link" to={guideStartPath}>Ir a la guía</Link>
    </main>
  );
}
