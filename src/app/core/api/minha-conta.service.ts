import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { DadosMinhaConta, MinhaConta } from '../models/usuario.models';

/** A própria conta do usuário logado (qualquer perfil). A API identifica o usuário pelo token. */
@Injectable({ providedIn: 'root' })
export class MinhaContaService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.apiUrl}/minha-conta`;

  obter(): Observable<MinhaConta> { return this.http.get<MinhaConta>(this.url); }
  atualizar(dados: DadosMinhaConta): Observable<MinhaConta> { return this.http.put<MinhaConta>(this.url, dados); }
  /** Troca (ou remove, com null) a própria foto. */
  alterarFoto(fotoId: string | null): Observable<MinhaConta> { return this.http.put<MinhaConta>(`${this.url}/foto`, { fotoId }); }
  alterarSenha(senhaAtual: string, novaSenha: string): Observable<{ message: string }> {
    return this.http.post<{ message: string }>(`${this.url}/senha`, { senhaAtual, novaSenha });
  }
}
