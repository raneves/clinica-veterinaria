import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, shareReplay } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  Adendo, AtendimentoAnterior, AtendimentoClinico, AtendimentoCompleto, Comentario, DominiosClinicos, ItemPrescricao,
  NovoAtendimentoClinico, NovoItemPrescricao, Notificacao, OpcoesEquipe, Pendencia, Pesagem, Receituario, ResumoAbertura, RetornoPrevisto, Secao,
} from '../models/atendimento.models';

/**
 * Atendimento clínico (RF-04 a RF-28). As ações de situação (enviar à revisão, devolver, validar) são rotas próprias:
 * a API confere quem pode fazer cada uma e o que falta preencher.
 */
@Injectable({ providedIn: 'root' })
export class AtendimentoClinicoService {
  private readonly http = inject(HttpClient);
  private readonly api = environment.apiUrl;

  /** Listas de apoio do atendimento, carregadas uma vez. */
  readonly dominios$: Observable<DominiosClinicos> = this.http.get<DominiosClinicos>(`${this.api}/dominios`).pipe(shareReplay({ bufferSize: 1, refCount: false }));

  porNumero(numero: string): Observable<AtendimentoCompleto> {
    return this.http.get<AtendimentoCompleto>(`${this.api}/atendimentos/numero/${encodeURIComponent(numero)}`);
  }
  abrir(dados: NovoAtendimentoClinico): Observable<AtendimentoClinico> { return this.http.post<AtendimentoClinico>(`${this.api}/atendimentos`, dados); }
  /** Grava o atendimento inteiro; número, data, situação e histórico são mantidos pela API. */
  salvar(a: AtendimentoClinico): Observable<AtendimentoClinico> { return this.http.put<AtendimentoClinico>(`${this.api}/atendimentos/${a.id}`, a); }

  /** RF-44: salvamento automático do rascunho (a API registra na auditoria como rascunho automático). */
  salvarRascunho(a: AtendimentoClinico): Observable<AtendimentoClinico> { return this.http.put<AtendimentoClinico>(`${this.api}/atendimentos/${a.id}`, a, { params: { rascunho: 1 } }); }

  anteriores(animalId: number): Observable<AtendimentoAnterior[]> {
    return this.http.get<AtendimentoAnterior[]>(`${this.api}/animais/${animalId}/atendimentos-anteriores`);
  }
  /** RF-04 e RF-23: últimos atendimentos, dias desde o primeiro e sugestão de tipo. */
  resumoAbertura(animalId: number): Observable<ResumoAbertura> { return this.http.get<ResumoAbertura>(`${this.api}/animais/${animalId}/resumo-abertura`); }
  equipe(clinicaId: string): Observable<OpcoesEquipe> { return this.http.get<OpcoesEquipe>(`${this.api}/equipe`, { params: { clinicaId } }); }

  // ---- RF-21 e RF-22 ----
  enviarRevisao(id: number): Observable<AtendimentoClinico> { return this.acao(id, 'enviar-revisao'); }
  devolver(id: number, comentario: string): Observable<AtendimentoClinico> { return this.acao(id, 'devolver', { comentario }); }
  validar(id: number): Observable<AtendimentoClinico> { return this.acao(id, 'validar'); }
  pendencias(id: number): Observable<Pendencia[]> { return this.http.post<Pendencia[]>(`${this.api}/atendimentos/${id}/pendencias`, {}); }
  comentar(id: number, secao: Secao, texto: string): Observable<AtendimentoClinico> { return this.acao(id, 'comentarios', { secao, texto }); }
  resolverComentario(id: number, comentario: Comentario): Observable<AtendimentoClinico> {
    return this.http.post<AtendimentoClinico>(`${this.api}/atendimentos/${id}/comentarios/${comentario.id}/resolver`, {});
  }
  adendo(id: number, secao: Secao, texto: string): Observable<Adendo> { return this.http.post<Adendo>(`${this.api}/atendimentos/${id}/adendos`, { secao, texto }); }

  // ---- RF-09 ----
  pesar(atendimentoId: number, pesoKg: number, escoreCorporal: number | null): Observable<Pesagem> {
    return this.http.post<Pesagem>(`${this.api}/pesagens`, { atendimentoId, pesoKg, escoreCorporal });
  }
  pesagensDoAnimal(animalId: number): Observable<Pesagem[]> {
    return this.http.get<Pesagem[]>(`${this.api}/pesagens`, { params: new HttpParams().set('animalId', animalId).set('_sort', 'dataHora').set('_order', 'asc') });
  }

  // ---- RF-16 a RF-20 ----
  salvarItem(item: NovoItemPrescricao): Observable<ItemPrescricao> {
    return item.id ? this.http.put<ItemPrescricao>(`${this.api}/prescricoes/${item.id}`, item) : this.http.post<ItemPrescricao>(`${this.api}/prescricoes`, item);
  }
  excluirItem(id: number): Observable<void> { return this.http.delete<void>(`${this.api}/prescricoes/${id}`); }
  assinarPrescricao(id: number, ciente: boolean): Observable<{ assinados: number }> {
    return this.http.post<{ assinados: number }>(`${this.api}/atendimentos/${id}/assinar-prescricao`, { ciente });
  }
  emitirReceituarios(id: number): Observable<Receituario[]> { return this.http.post<Receituario[]>(`${this.api}/atendimentos/${id}/receituarios`, {}); }
  receituario(id: number | string): Observable<Receituario> { return this.http.get<Receituario>(`${this.api}/receituarios/${id}`); }

  // ---- RF-28 ----
  retornosPrevistos(filtro: { de?: string; ate?: string; situacao?: string }): Observable<RetornoPrevisto[]> {
    let p = new HttpParams();
    for (const [k, v] of Object.entries(filtro)) if (v) p = p.set(k, v);
    return this.http.get<RetornoPrevisto[]>(`${this.api}/retornos-previstos`, { params: p });
  }

  // ---- notificações (RF-21: o aluno é avisado da devolução) ----
  notificacoes(): Observable<Notificacao[]> { return this.http.get<Notificacao[]>(`${this.api}/notificacoes/minhas`); }
  marcarLida(id: number): Observable<Notificacao> { return this.http.post<Notificacao>(`${this.api}/notificacoes/${id}/lida`, {}); }
  marcarTodasLidas(): Observable<unknown> { return this.http.post(`${this.api}/notificacoes/todas-lidas`, {}); }

  private acao(id: number, nome: string, corpo: object = {}): Observable<AtendimentoClinico> {
    return this.http.post<AtendimentoClinico>(`${this.api}/atendimentos/${id}/${nome}`, corpo);
  }
}
