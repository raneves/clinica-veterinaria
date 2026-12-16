import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { AtendimentoClinico, Tcle } from '../models/atendimento.models';
import { DataIso, Exame } from '../models/clinica.models';
import {
  CasoRelato, ConfigAvisos, EventoAuditoria, EventoPrescricao, ExameAberto, ItemAgenda, Mensagem, ModeloMensagem, NovoItemAgenda, OpcoesAgenda,
  RespostaMensagem, ResponsaveisDoAnimal, ResumoCatalogo, SituacaoAgenda,
} from '../models/requisitos.models';

/** Rotas novas da v1.6: agenda, avisos, auditoria, exames solicitados, responsáveis do animal, TCLE e relato, exportação. */
@Injectable({ providedIn: 'root' })
export class RequisitosService {
  private readonly http = inject(HttpClient);
  private readonly api = environment.apiUrl;

  // ---- RF-56 agenda ----
  opcoesAgenda(): Observable<OpcoesAgenda> { return this.http.get<OpcoesAgenda>(`${this.api}/agenda/opcoes`); }
  agenda(de: DataIso, ate: DataIso, professorId?: number | null): Observable<ItemAgenda[]> {
    let p = new HttpParams().set('de', de).set('ate', ate);
    if (professorId) p = p.set('professorId', professorId);
    return this.http.get<ItemAgenda[]>(`${this.api}/agenda`, { params: p });
  }
  aAgendar(): Observable<ItemAgenda[]> { return this.http.get<ItemAgenda[]>(`${this.api}/agenda/a-agendar`); }
  criarItem(dados: NovoItemAgenda): Observable<ItemAgenda> { return this.http.post<ItemAgenda>(`${this.api}/agenda`, dados); }
  alterarItem(id: number, dados: Partial<NovoItemAgenda> & { motivo?: string }): Observable<ItemAgenda> { return this.http.put<ItemAgenda>(`${this.api}/agenda/${id}`, dados); }
  situacaoItem(id: number, situacao: SituacaoAgenda, motivo?: string): Observable<ItemAgenda> { return this.http.post<ItemAgenda>(`${this.api}/agenda/${id}/situacao`, { situacao, motivo }); }
  tratarResposta(id: number, dados: { acao: 'aceitar' | 'remarcar' | 'descartar'; data?: string; hora?: string; encaixe?: boolean }): Observable<ItemAgenda> {
    return this.http.post<ItemAgenda>(`${this.api}/agenda/${id}/tratar-resposta`, dados);
  }

  // ---- RF-51, RF-52, RF-61 avisos ----
  avisar(id: number, dados: { modeloId?: number; manual?: boolean } = {}): Observable<Mensagem> { return this.http.post<Mensagem>(`${this.api}/agenda/${id}/avisar`, dados); }
  avisoPronto(id: number): Observable<{ texto: string; telefone: string; link: string; aceitaAvisos: boolean }> { return this.http.get<{ texto: string; telefone: string; link: string; aceitaAvisos: boolean }>(`${this.api}/agenda/${id}/aviso-pronto`); }
  mensagens(filtro: { agendaId?: number; falhas?: boolean } = {}): Observable<Mensagem[]> {
    let p = new HttpParams();
    if (filtro.agendaId) p = p.set('agendaId', filtro.agendaId);
    if (filtro.falhas) p = p.set('situacao', 'falhas');
    return this.http.get<Mensagem[]>(`${this.api}/mensagens`, { params: p });
  }
  tratarFalha(id: number): Observable<Mensagem> { return this.http.post<Mensagem>(`${this.api}/mensagens/${id}/tratada`, {}); }
  estadoMensagem(id: number, status: string): Observable<Mensagem> { return this.http.post<Mensagem>(`${this.api}/mensagens/${id}/estado`, { status }); }
  responderMensagem(id: number, dados: { tipo: RespostaMensagem['tipo']; texto?: string; novaData?: string; novaHora?: string }): Observable<Mensagem> {
    return this.http.post<Mensagem>(`${this.api}/mensagens/${id}/resposta`, dados);
  }
  modelos(): Observable<ModeloMensagem[]> { return this.http.get<ModeloMensagem[]>(`${this.api}/modelosMensagem`); }
  salvarModelo(m: Partial<ModeloMensagem>): Observable<ModeloMensagem> {
    return m.id ? this.http.put<ModeloMensagem>(`${this.api}/modelosMensagem/${m.id}`, m) : this.http.post<ModeloMensagem>(`${this.api}/modelosMensagem`, m);
  }
  configAvisos(): Observable<ConfigAvisos> { return this.http.get<ConfigAvisos>(`${this.api}/mensagens-config`); }
  salvarAvisosClinica(id: string, dados: unknown): Observable<unknown> { return this.http.put(`${this.api}/clinicas/${id}/avisos`, dados); }

  // ---- RF-53 retorno programado ----
  programarRetorno(id: number, dados: { tipo: 'data' | 'previsao' | 'dispensa'; data?: string; hora?: string; dias?: number; justificativa?: string; encaixe?: boolean }): Observable<{ atendimento: AtendimentoClinico; aviso: string | null }> {
    return this.http.post<{ atendimento: AtendimentoClinico; aviso: string | null }>(`${this.api}/atendimentos/${id}/retorno-programado`, dados);
  }

  // ---- RF-55 exames ----
  solicitarExames(atendimentoId: number, exames: string[], observacao = ''): Observable<Exame[]> { return this.http.post<Exame[]>(`${this.api}/atendimentos/${atendimentoId}/solicitar-exames`, { exames, observacao }); }
  situacaoExame(id: number, situacao: string, motivo?: string): Observable<Exame> { return this.http.post<Exame>(`${this.api}/exames/${id}/situacao`, { situacao, motivo }); }
  validarPedido(id: number, aceita: boolean, motivo?: string): Observable<Exame> { return this.http.post<Exame>(`${this.api}/exames/${id}/validar-pedido`, { aceita, motivo }); }
  examesAbertos(animalId: number): Observable<ExameAberto[]> { return this.http.get<ExameAberto[]>(`${this.api}/animais/${animalId}/exames-abertos`); }

  // ---- RF-54 responsáveis do animal ----
  responsaveisDoAnimal(animalId: number): Observable<ResponsaveisDoAnimal> { return this.http.get<ResponsaveisDoAnimal>(`${this.api}/animais/${animalId}/responsaveis`); }
  incluirResponsavel(animalId: number, responsavelId: number, vinculo: string): Observable<ResponsaveisDoAnimal> { return this.http.post<ResponsaveisDoAnimal>(`${this.api}/animais/${animalId}/responsaveis`, { responsavelId, vinculo }); }
  retirarResponsavel(animalId: number, responsavelId: number): Observable<ResponsaveisDoAnimal> { return this.http.delete<ResponsaveisDoAnimal>(`${this.api}/animais/${animalId}/responsaveis/${responsavelId}`); }
  trocarPrincipal(animalId: number, responsavelId: number, vinculoAnterior: string, motivo: string): Observable<ResponsaveisDoAnimal> {
    return this.http.post<ResponsaveisDoAnimal>(`${this.api}/animais/${animalId}/responsavel-principal`, { responsavelId, vinculoAnterior, motivo });
  }

  // ---- RF-29 e RF-31 ----
  registrarTcle(id: number, dados: { data: string; versaoTermo: string; arquivoId: string }): Observable<AtendimentoClinico & { tcle: Tcle }> { return this.http.post<AtendimentoClinico & { tcle: Tcle }>(`${this.api}/atendimentos/${id}/tcle`, dados); }
  marcarRelato(id: number, marcado: boolean, justificativa: string): Observable<AtendimentoClinico> { return this.http.post<AtendimentoClinico>(`${this.api}/atendimentos/${id}/relato-caso`, { marcado, justificativa }); }
  casos(filtro: { marcado?: string; autorizado?: string; tcle?: string; q?: string }): Observable<{ total: number; itens: CasoRelato[] }> {
    let p = new HttpParams();
    for (const [k, v] of Object.entries(filtro)) if (v) p = p.set(k, v);
    return this.http.get<{ total: number; itens: CasoRelato[] }>(`${this.api}/casos-relato`, { params: p });
  }

  // ---- RF-16 e RNF-07 ----
  eventosPrescricao(atendimentoId: number): Observable<EventoPrescricao[]> { return this.http.get<EventoPrescricao[]>(`${this.api}/atendimentos/${atendimentoId}/prescricao-eventos`); }
  verificacao(receituarioId: number): Observable<{ codigo: string; emitidoEm: string; integro: boolean }> { return this.http.get<{ codigo: string; emitidoEm: string; integro: boolean }>(`${this.api}/receituarios/${receituarioId}/verificacao`); }

  // ---- RNF-05 e RF-47 ----
  auditoria(filtro: { de?: string; ate?: string; usuario?: string; prontuario?: string; acao?: string; pagina?: number; limite?: number }): Observable<{ total: number; itens: EventoAuditoria[] }> {
    let p = new HttpParams();
    for (const [k, v] of Object.entries(filtro)) if (v !== undefined && v !== '') p = p.set(k, String(v));
    return this.http.get<{ total: number; itens: EventoAuditoria[] }>(`${this.api}/auditoria`, { params: p });
  }

  // ---- RF-39 e RNF-12 ----
  /** Baixa a base anonimizada (CSV, JSON ou dicionário) como arquivo. O token vai no cabeçalho, por isso o download passa pelo HttpClient. */
  exportar(formato: 'csv' | 'json' | 'dicionario', filtro: { clinicaId?: string; de?: string; ate?: string } = {}): Observable<Blob> {
    let p = new HttpParams().set('formato', formato);
    for (const [k, v] of Object.entries(filtro)) if (v) p = p.set(k, v);
    return this.http.get(`${this.api}/exportacao/pesquisa`, { params: p, responseType: 'blob' });
  }

  // ---- RNF-18 ----
  atualizarCatalogo(csv: string, origem: string): Observable<ResumoCatalogo> { return this.http.post<ResumoCatalogo>(`${this.api}/catalogo/atualizar`, { csv, origem }); }
  atualizacoesCatalogo(): Observable<ResumoCatalogo[]> { return this.http.get<ResumoCatalogo[]>(`${this.api}/catalogo/atualizacoes`); }
}
