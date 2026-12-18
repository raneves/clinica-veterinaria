import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { Perfil } from '../models/inicio.models';

export interface Usuario { id: number; nome: string; email: string; perfil: Perfil; /** Foto da barra superior (sem foto: imagem padrão). */ fotoId?: string | null; }
/** Clínica do usuário; `perfil` é o perfil dele nessa clínica (RF-40: perfil por clínica). */
export interface Clinica { id: string; nome: string; endereco: string; perfil?: Perfil; }
export interface LoginResposta { token: string; usuario: Usuario; clinicas: Clinica[]; }
export interface ConfigPublica {
  produto: { nome: string; titulo: string; descricao: string; destaques: { icone: string; texto: string }[]; rodape: string };
  seguranca: { sessaoMinutos: number; maxTentativas: number; bloqueioMinutos: number; senhaMinima: number; recuperacaoMinutos: number };
  sso: { habilitado: boolean; url: string };
}
interface Sessao extends LoginResposta { clinicaId: string; }

const CHAVE = 'cv_sessao';
const CHAVE_CLINICA = (usuarioId: number) => `cv_clinica_${usuarioId}`;

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  /** localStorage em aparelho pessoal; sessionStorage em aparelho compartilhado (a sessão acaba ao fechar a aba). */
  private armazenamento: Storage = localStorage;
  private readonly sessao = signal<Sessao | null>(this.restaurar());

  readonly usuario = computed(() => this.sessao()?.usuario ?? null);
  readonly token = computed(() => this.sessao()?.token ?? null);
  readonly clinicas = computed(() => this.sessao()?.clinicas ?? []);
  readonly clinica = computed(() => this.clinicas().find(c => c.id === this.sessao()?.clinicaId) ?? null);
  readonly logado = computed(() => this.sessao() !== null);
  /** Perfil ativo: o do usuário na clínica escolhida (cai para o perfil da sessão se a clínica não informar). */
  readonly perfil = computed<Perfil | null>(() => this.clinica()?.perfil ?? this.usuario()?.perfil ?? null);

  configPublica(): Observable<ConfigPublica> {
    return this.http.get<ConfigPublica>(`${environment.apiUrl}/auth/config`);
  }

  /** Valida as credenciais. A sessão só começa em `iniciarSessao` (depois de escolher a clínica). */
  autenticar(usuario: string, senha: string): Observable<LoginResposta> {
    return this.http.post<LoginResposta>(`${environment.apiUrl}/auth/login`, { usuario, senha });
  }

  /** Pede o link de redefinição. A resposta é sempre a mesma; em desenvolvimento a API devolve `linkDev` (não há e-mail real). */
  recuperarSenha(usuario: string): Observable<{ message: string; linkDev?: string }> {
    return this.http.post<{ message: string; linkDev?: string }>(`${environment.apiUrl}/auth/recuperar-senha`, { usuario });
  }

  redefinirSenha(token: string, novaSenha: string): Observable<{ message: string }> {
    return this.http.post<{ message: string }>(`${environment.apiUrl}/auth/redefinir-senha`, { token, novaSenha });
  }

  iniciarSessao(resp: LoginResposta, clinicaId: string, aparelhoCompartilhado: boolean): void {
    this.armazenamento = aparelhoCompartilhado ? sessionStorage : localStorage;
    (aparelhoCompartilhado ? localStorage : sessionStorage).removeItem(CHAVE);
    this.salvar({ ...resp, clinicaId });
  }

  trocarClinica(clinicaId: string): void {
    const s = this.sessao();
    if (s?.clinicas.some(c => c.id === clinicaId)) this.salvar({ ...s, clinicaId });
  }

  /** Sessão deslizante: a API devolve um token novo a cada uso. */
  renovarToken(token: string): void {
    const s = this.sessao();
    if (s && s.token !== token) this.salvar({ ...s, token });
  }

  /** Depois de "Minha conta": atualiza nome, e-mail e foto na sessão (a barra superior passa a mostrá-los). */
  atualizarUsuario(parcial: Partial<Pick<Usuario, 'nome' | 'email' | 'fotoId'>>): void {
    const s = this.sessao();
    if (s) this.salvar({ ...s, usuario: { ...s.usuario, ...parcial } });
  }

  logout(): void {
    this.sessao.set(null);
    localStorage.removeItem(CHAVE);
    sessionStorage.removeItem(CHAVE);
  }

  clinicaLembrada(usuarioId: number): string | null { return localStorage.getItem(CHAVE_CLINICA(usuarioId)); }
  lembrarClinica(usuarioId: number, clinicaId: string | null): void {
    if (clinicaId) localStorage.setItem(CHAVE_CLINICA(usuarioId), clinicaId);
    else localStorage.removeItem(CHAVE_CLINICA(usuarioId));
  }

  private salvar(s: Sessao): void {
    this.sessao.set(s);
    this.armazenamento.setItem(CHAVE, JSON.stringify(s));
  }

  private restaurar(): Sessao | null {
    for (const store of [sessionStorage, localStorage]) {
      try {
        const s = JSON.parse(store.getItem(CHAVE) ?? 'null') as Sessao | null;
        if (s?.token && s.usuario && s.clinicaId) { this.armazenamento = store; return s; }
      } catch { /* ignora sessão corrompida */ }
    }
    return null;
  }
}
