import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { environment } from '../../../environments/environment';
import { ConfigPublica } from '../../core/auth/auth.service';
import { SIMBOLO_INSTITUICAO } from '../../shared/marca-instituicao/marca-instituicao.component';
import { LoginComponent } from './login.component';

const CONFIG: ConfigPublica = {
  produto: {
    nome: 'Prontuário Veterinário',
    titulo: 'Título',
    descricao: 'Descrição',
    destaques: [],
    rodape: 'Clínica-Escola',
  },
  seguranca: {
    sessaoMinutos: 30,
    maxTentativas: 3,
    senhaMinima: 8,
    recuperacaoMinutos: 30,
  },
  sso: { habilitado: false, url: '' },
};

describe('LoginComponent', () => {
  let fixture: ComponentFixture<LoginComponent>;
  let http: HttpTestingController;
  const el = (): HTMLElement => fixture.nativeElement;

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(LoginComponent);
    fixture.detectChanges();
  });

  afterEach(() => http.verify());

  it('mostra o símbolo da Unopar e o nome do produto no painel', () => {
    http.expectOne(`${environment.apiUrl}/auth/config`).flush(CONFIG);
    fixture.detectChanges();
    const logo = el().querySelector('.brand .logo')!;
    expect(logo.querySelector('app-marca-instituicao img')?.getAttribute('src')).toBe(
      SIMBOLO_INSTITUICAO.src,
    );
    expect(logo.textContent).toContain('Prontuário Veterinário');
  });

  it('mantém o símbolo e avisa quando a API está fora do ar', () => {
    http
      .expectOne(`${environment.apiUrl}/auth/config`)
      .flush(null, { status: 0, statusText: 'Unknown Error' });
    fixture.detectChanges();
    expect(el().querySelector('.brand app-marca-instituicao')).not.toBeNull();
    expect(el().querySelector('.notice.warn')?.textContent).toContain(
      'Não foi possível conectar à API',
    );
  });

  it('não envia o formulário vazio', () => {
    http.expectOne(`${environment.apiUrl}/auth/config`).flush(CONFIG);
    fixture.componentInstance.entrar();
    http.expectNone(`${environment.apiUrl}/auth/login`);
    expect(fixture.componentInstance.form.touched).toBe(true);
  });

  it('avisa na última tentativa e manda procurar o administrador quando bloqueia', () => {
    http.expectOne(`${environment.apiUrl}/auth/config`).flush(CONFIG);
    const errar = (status: number, corpo: object) => {
      fixture.componentInstance.form.patchValue({ usuario: 'ana', senha: 'errada' });
      fixture.componentInstance.entrar();
      http.expectOne(`${environment.apiUrl}/auth/login`).flush(corpo, { status, statusText: 'Erro' });
      fixture.detectChanges();
      return el().querySelector('.notice.warn')?.textContent ?? '';
    };
    expect(errar(401, { tentativasRestantes: 2 })).toContain('Restam 2 tentativas');
    expect(errar(401, { tentativasRestantes: 0 })).toContain('Se errar de novo, o usuário será bloqueado');
    expect(errar(423, {})).toContain('Peça ao administrador');
  });
});
