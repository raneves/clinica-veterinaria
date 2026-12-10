import { HttpParams } from '@angular/common/http';
import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map, of, switchMap } from 'rxjs';
import { environment } from '../../../environments/environment';
import { Animal, Atendimento } from '../models/clinica.models';
import { Pagina } from './crud.service';

export interface AtendimentoComPaciente extends Atendimento { animal: Animal | null; }

/** Quadro de atendimentos (cards por situação). */
export type ColunaQuadroId = 'avaliacao' | 'andamento' | 'validado' | 'devolvido' | 'concluido';
export interface CartaoAtendimento {
  id: number; numero: string; data: string; tipo: string; status: string; coluna: ColunaQuadroId;
  queixa: string; diagnostico: string; alunos: string; professores: string;
  animal: { id: number; nome: string; especie: string; raca: string; sexo: string; idade: string; pesoKg: number | null; prontuario: string; fotoId: string | null } | null;
  responsavel: { id: number; nome: string; telefone: string; municipio: string; uf: string; fotoId: string | null; pacientes: number; desde: string | null } | null;
}
export interface ColunaQuadro { id: ColunaQuadroId; nome: string; descricao: string; total: number; cards: CartaoAtendimento[]; }
export interface QuadroAtendimentos { total: number; colunas: ColunaQuadro[]; }
export interface ConsultaQuadro { q?: string; situacao?: ColunaQuadroId | ''; aluno?: string; limites?: Partial<Record<ColunaQuadroId, number>>; }
export interface ConsultaAtendimentos {
  q?: string; pagina: number; tamanho: number; status?: string; aluno?: string; maisAntigoPrimeiro?: boolean;
}

/** Lista de atendimentos de toda a clínica (telas Atendimentos, Meus atendimentos e Fila de revisão). */
@Injectable({ providedIn: 'root' })
export class AtendimentoListaService {
  private readonly http = inject(HttpClient);
  private readonly api = environment.apiUrl;

  listar(c: ConsultaAtendimentos): Observable<Pagina<AtendimentoComPaciente>> {
    let p = new HttpParams().set('_page', c.pagina).set('_limit', c.tamanho)
      .set('_sort', 'data,id').set('_order', c.maisAntigoPrimeiro ? 'asc,asc' : 'desc,desc');
    if (c.q) p = p.set('q', c.q);
    if (c.status) p = p.set('status', c.status);
    if (c.aluno) p = p.set('aluno', c.aluno);
    return this.http.get<Atendimento[]>(`${this.api}/atendimentos`, { params: p, observe: 'response' }).pipe(
      switchMap(r => {
        const itens = r.body ?? [];
        const total = Number(r.headers.get('X-Total-Count') ?? itens.length);
        const ids = [...new Set(itens.map(a => a.animalId))];
        if (!ids.length) return of<Pagina<AtendimentoComPaciente>>({ itens: [], total });
        const params = ids.reduce((q, id) => q.append('id', id), new HttpParams());
        return this.http.get<Animal[]>(`${this.api}/animais`, { params }).pipe(
          map(animais => {
            const porId = new Map(animais.map(a => [a.id, a]));
            return { itens: itens.map(a => ({ ...a, animal: porId.get(a.animalId) ?? null })), total };
          }),
        );
      }),
    );
  }

  /** Quadro: atendimentos da clínica ativa agrupados por situação (até 20 por coluna; `limites` amplia uma coluna). */
  quadro(c: ConsultaQuadro): Observable<QuadroAtendimentos> {
    let p = new HttpParams();
    if (c.q) p = p.set('q', c.q);
    if (c.situacao) p = p.set('situacao', c.situacao);
    if (c.aluno) p = p.set('aluno', c.aluno);
    const limites = Object.entries(c.limites ?? {}).map(([k, v]) => `${k}:${v}`).join(',');
    if (limites) p = p.set('limites', limites);
    return this.http.get<QuadroAtendimentos>(`${this.api}/atendimentos/quadro`, { params: p });
  }

  /** Atendimento mais antigo aguardando revisão (botão "Revisar próximo"). */
  proximoParaRevisar(): Observable<Atendimento | null> {
    const p = new HttpParams().set('status', 'Em revisão').set('_sort', 'data,id').set('_order', 'asc,asc').set('_limit', 1);
    return this.http.get<Atendimento[]>(`${this.api}/atendimentos`, { params: p }).pipe(map(l => l[0] ?? null));
  }

  porNumero(numero: string): Observable<Atendimento | null> {
    return this.http.get<Atendimento[]>(`${this.api}/atendimentos`, { params: { numero } }).pipe(map(l => l[0] ?? null));
  }
}
