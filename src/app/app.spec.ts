import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { environment } from '../environments/environment';
import { App } from './app';
import { AuthService } from './core/auth/auth.service';
import { SIMBOLO_INSTITUICAO } from './shared/marca-instituicao/marca-instituicao.component';

describe('App (barra e rodapé)', () => {
  let http: HttpTestingController;

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  const criar = () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    http
      .match(`${environment.apiUrl}/auth/config`)
      .forEach((r) => r.flush(null, { status: 0, statusText: 'Unknown Error' }));
    http.match(`${environment.apiUrl}/notificacoes/minhas`).forEach((r) => r.flush([]));
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  };

  it('mostra o símbolo da Unopar no rodapé para o usuário logado', () => {
    TestBed.inject(AuthService).iniciarSessao(
      {
        token: 't',
        usuario: { id: 1, nome: 'Ana Souza', email: 'ana@x.br', perfil: 'aluno' },
        clinicas: [{ id: 'c1', nome: 'Clínica 1', endereco: '' }],
      },
      'c1',
      false,
    );
    const el = criar();
    const img = el.querySelector('footer.rodape app-marca-instituicao img');
    expect(img?.getAttribute('src')).toBe(SIMBOLO_INSTITUICAO.src);
    expect(el.querySelector('footer.rodape')?.textContent).toContain(environment.appName);
  });

  it('não mostra barra nem rodapé sem sessão', () => {
    const el = criar();
    expect(el.querySelector('footer.rodape')).toBeNull();
    expect(el.querySelector('header.barra')).toBeNull();
  });
});
