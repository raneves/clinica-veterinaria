import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { environment } from '../../../environments/environment';
import { Clinica } from '../auth/auth.service';
import { Dominios } from '../models/clinica.models';
import { NovoUsuario, OpcoesUsuario, Turma, UsuarioSistema } from '../models/usuario.models';
import { CrudService } from './crud.service';

/** Gestão de usuários (RF-40). A API só aceita as operações de escrita do perfil Administrador; usuários são desativados, nunca apagados. */
@Injectable({ providedIn: 'root' })
export class UsuarioService extends CrudService<UsuarioSistema, NovoUsuario> {
  protected readonly recurso = 'usuarios';
  private readonly cliente = inject(HttpClient);
  private readonly api = environment.apiUrl;

  desativar(id: number, motivo: string): Observable<UsuarioSistema> {
    return this.cliente.post<UsuarioSistema>(`${this.api}/usuarios/${id}/desativar`, { motivo });
  }
  reativar(id: number): Observable<UsuarioSistema> {
    return this.cliente.post<UsuarioSistema>(`${this.api}/usuarios/${id}/reativar`, {});
  }

  /** Libera quem foi bloqueado por tentativas de login (RNF-04). */
  desbloquear(id: number): Observable<UsuarioSistema> {
    return this.cliente.post<UsuarioSistema>(`${this.api}/usuarios/${id}/desbloquear`, {});
  }

  clinicas(): Observable<Clinica[]> { return this.cliente.get<Clinica[]>(`${this.api}/clinicas`); }
  turmas(): Observable<Turma[]> { return this.cliente.get<Turma[]>(`${this.api}/turmas`); }

  /** Listas de apoio do formulário: perfis (7), situações do CRMV e UFs. */
  opcoes(): Observable<OpcoesUsuario> {
    return this.cliente.get<Dominios & { perfis: OpcoesUsuario['perfis']; situacoesCrmv: string[] }>(`${this.api}/dominios`).pipe(
      map(d => ({ perfis: d.perfis, situacoesCrmv: d.situacoesCrmv, ufs: d.ufs })),
    );
  }
}
