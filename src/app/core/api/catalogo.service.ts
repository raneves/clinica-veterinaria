import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ClinicaCadastro, FaixaReferencia, ItemLista, Medicamento, ParametroVital, RegistroHistoricoLista } from '../models/atendimento.models';

/** Coleções editáveis por tela (RF-17, RF-41 e RF-42). Nada é apagado: o item é desativado e continua nos registros antigos. */
export type ColecaoLista = 'especies' | 'racas' | 'pelagens' | 'diagnosticos' | 'examesCatalogo';

@Injectable({ providedIn: 'root' })
export class CatalogoService {
  private readonly http = inject(HttpClient);
  private readonly api = environment.apiUrl;

  // ---- listas simples ----
  listar(colecao: ColecaoLista, somenteAtivos = false): Observable<ItemLista[]> {
    let p = new HttpParams().set('_sort', colecao === 'especies' ? 'ordem' : 'nome');
    if (somenteAtivos) p = p.set('ativo', true);
    return this.http.get<ItemLista[]>(`${this.api}/${colecao}`, { params: p });
  }
  salvarItem(colecao: ColecaoLista, item: Partial<ItemLista>): Observable<ItemLista> {
    return item.id ? this.http.put<ItemLista>(`${this.api}/${colecao}/${item.id}`, item) : this.http.post<ItemLista>(`${this.api}/${colecao}`, item);
  }
  /** Ativa ou desativa (PATCH só com `ativo`). */
  alternarAtivo(colecao: string, id: number | string, ativo: boolean): Observable<unknown> {
    return this.http.patch(`${this.api}/${colecao}/${id}`, { ativo });
  }

  // ---- faixas de referência dos sinais vitais ----
  parametros(): Observable<ParametroVital[]> { return this.http.get<ParametroVital[]>(`${this.api}/parametrosVitais`); }
  faixas(): Observable<FaixaReferencia[]> {
    return this.http.get<FaixaReferencia[]>(`${this.api}/faixasReferencia`, { params: { _sort: 'vigenteDesde', _order: 'desc' } });
  }
  novaFaixa(f: Pick<FaixaReferencia, 'especieId' | 'parametroId' | 'minimo' | 'maximo' | 'fonte'>): Observable<FaixaReferencia> {
    return this.http.post<FaixaReferencia>(`${this.api}/faixasReferencia`, f);
  }
  novaVersaoFaixa(id: number, f: Pick<FaixaReferencia, 'minimo' | 'maximo' | 'fonte'>): Observable<FaixaReferencia> {
    return this.http.post<FaixaReferencia>(`${this.api}/faixasReferencia/${id}/nova-versao`, f);
  }

  historico(colecao?: string): Observable<RegistroHistoricoLista[]> {
    let p = new HttpParams().set('_sort', 'id').set('_order', 'desc').set('_limit', 200);
    if (colecao) p = p.set('colecao', colecao);
    return this.http.get<RegistroHistoricoLista[]>(`${this.api}/historicoListas`, { params: p });
  }

  // ---- RF-17: medicamentos ----
  medicamentos(): Observable<Medicamento[]> { return this.http.get<Medicamento[]>(`${this.api}/medicamentos`, { params: { _sort: 'nomeComercial' } }); }
  buscarMedicamentos(q: string): Observable<Medicamento[]> { return this.http.get<Medicamento[]>(`${this.api}/medicamentos/busca`, { params: { q } }); }
  salvarMedicamento(m: Partial<Medicamento>): Observable<Medicamento> {
    return m.id ? this.http.put<Medicamento>(`${this.api}/medicamentos/${m.id}`, m) : this.http.post<Medicamento>(`${this.api}/medicamentos`, m);
  }
  importarMedicamentos(csv: string): Observable<{ incluidos: number; atualizados: number; erros: { linha: number; motivo: string }[] }> {
    return this.http.post<{ incluidos: number; atualizados: number; erros: { linha: number; motivo: string }[] }>(`${this.api}/medicamentos/importar`, { csv });
  }

  // ---- RF-41: clínicas ----
  clinicas(): Observable<ClinicaCadastro[]> { return this.http.get<ClinicaCadastro[]>(`${this.api}/clinicas`, { params: { _sort: 'nome' } }); }
  salvarClinica(c: Partial<ClinicaCadastro>, editando: boolean): Observable<ClinicaCadastro> {
    return editando ? this.http.put<ClinicaCadastro>(`${this.api}/clinicas/${c.id}`, c) : this.http.post<ClinicaCadastro>(`${this.api}/clinicas`, c);
  }
}
