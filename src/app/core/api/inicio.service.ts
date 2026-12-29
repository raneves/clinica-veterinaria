import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, forkJoin, map, of } from 'rxjs';
import { environment } from '../../../environments/environment';
import { Animal, Responsavel, ResponsavelTecnico, UsuarioResumo } from '../models/clinica.models';
import { AuthService } from '../auth/auth.service';
import { podeVerProntuario } from '../auth/acesso';
import { nomeEspecie } from '../util/animal.util';
import {
  AgendaHojeRow, AtendimentoDia, Barra, FilaRevisaoRow, Indicador, InicioDados, ItemRevisao, MeuAtendimento,
  MeuAtendimentoRow, Perfil, PerfilInfo, RetornoRow, Retorno, RevisaoProfessor, RtResumo,
} from '../models/inicio.models';

interface Catalogo { animal(id: number): Animal; responsavel(id: number): Responsavel; especie(a: Animal): string; }

@Injectable({ providedIn: 'root' })
export class InicioService {
  private readonly http = inject(HttpClient);
  private readonly api = environment.apiUrl;
  private readonly auth = inject(AuthService);

  /**
   * Carrega só o que o perfil usa. Pacientes e responsáveis só para quem acessa prontuário: no modo demonstração, coordenação e
   * pesquisador veem a tela dos outros perfis sem as listas nominais.
   */
  carregar(perfil: Perfil): Observable<InicioDados> {
    const get = <T>(recurso: string, params: Record<string, string> = {}) => this.http.get<T>(`${this.api}/${recurso}`, { params });
    const vazio = <T>(): Observable<T[]> => of([]);
    const usa = (...perfis: Perfil[]) => perfis.includes(perfil);

    return forkJoin({
      saudacao: get<PerfilInfo>(`perfis/${perfil}`),
      indicadores: get<Indicador[]>('indicadores', { perfil, _sort: 'ordem' }),
      catalogo: usa('recepcao', 'aluno', 'professor') && podeVerProntuario(this.auth.perfil()) ? this.catalogo() : of(null),
      agenda: usa('recepcao', 'professor') ? get<AgendaHojeRow[]>('agendaHoje', { _sort: 'hora' }) : vazio<AgendaHojeRow>(),
      retornos: usa('recepcao', 'aluno', 'professor') ? get<RetornoRow[]>('retornos') : vazio<RetornoRow>(),
      fila: perfil === 'professor' ? get<FilaRevisaoRow[]>('filaRevisao', { _sort: 'enviadoHaMin' }) : vazio<FilaRevisaoRow>(),
      emRevisao: perfil === 'professor' && podeVerProntuario(this.auth.perfil()) ? get<{ numero: string; animalId: number }[]>('atendimentos', { status: 'Em revisão' }) : vazio<{ numero: string; animalId: number }>(),
      meus: perfil === 'aluno' ? get<MeuAtendimentoRow[]>('meusAtendimentos') : vazio<MeuAtendimentoRow>(),
      portfolio: perfil === 'aluno' ? get<Barra[]>('portfolio') : vazio<Barra>(),
      especiesMes: perfil === 'coord' ? get<Barra[]>('especiesMes') : vazio<Barra>(),
      revisoes: perfil === 'coord' ? get<RevisaoProfessor[]>('revisoesProfessor') : vazio<RevisaoProfessor>(),
      rt: usa('rt', 'admin') ? this.rtVigente() : of(null),
    }).pipe(map(r => {
      const c = r.catalogo;
      const atendimentosHoje: AtendimentoDia[] = c ? r.agenda.map(a => ({
        hora: a.hora, animal: c.animal(a.animalId).nome, especie: c.especie(c.animal(a.animalId)),
        responsavel: c.responsavel(c.animal(a.animalId).responsavelId).nome, tipo: a.tipo, situacao: a.situacao, aluno: a.aluno,
      })) : [];
      const retornos: Retorno[] = c ? r.retornos.map(x => mapearRetorno(x, c)) : [];
      const meusAtendimentos: MeuAtendimento[] = c ? r.meus.map(m => ({
        animalId: m.animalId, animal: c.animal(m.animalId).nome, numero: m.numero, detalhe: m.detalhe, situacao: m.situacao, acao: m.acao, icone: m.icone,
      })) : [];
      const filaRevisao: ItemRevisao[] = c ? r.fila.map(f => ({
        animalId: f.animalId, animal: c.animal(f.animalId).nome, especie: c.especie(c.animal(f.animalId)), aluno: f.aluno,
        enviado: haTempo(f.enviadoHaMin), oQueRevisar: f.oQueRevisar, numero: r.emRevisao.find(a => a.animalId === f.animalId)?.numero,
      })) : [];
      return {
        saudacao: r.saudacao, indicadores: r.indicadores, atendimentosHoje,
        emAndamento: atendimentosHoje.filter(a => ['rasc', 'rev', 'dev'].includes(a.situacao)),
        retornos, retornosHoje: retornos.filter(x => !x.atrasado),
        filaRevisao, meusAtendimentos, continuar: meusAtendimentos.find(m => m.situacao === 'rasc') ?? null,
        portfolio: r.portfolio, especiesMes: r.especiesMes, revisoesProfessor: r.revisoes, rt: r.rt,
      } satisfies InicioDados;
    }));
  }

  /** Todos os retornos (tela "Retornos"): os atrasados primeiro, do mais antigo para o mais recente. */
  retornos(): Observable<Retorno[]> {
    return forkJoin({ rows: this.http.get<RetornoRow[]>(`${this.api}/retornos`), c: this.catalogo() }).pipe(
      map(({ rows, c }) => rows.map(x => mapearRetorno(x, c)).sort((a, b) => Number(b.atrasado) - Number(a.atrasado))),
    );
  }

  indicadores(perfil: Perfil): Observable<Indicador[]> {
    return this.http.get<Indicador[]>(`${this.api}/indicadores`, { params: { perfil, _sort: 'ordem' } });
  }
  revisoesProfessor(): Observable<RevisaoProfessor[]> { return this.http.get<RevisaoProfessor[]>(`${this.api}/revisoesProfessor`); }
  portfolio(): Observable<Barra[]> { return this.http.get<Barra[]>(`${this.api}/portfolio`); }

  /** RT vigente da clínica ativa, com nome e CRMV (RF-40 v1.1). */
  private rtVigente(): Observable<RtResumo | null> {
    const clinicaId = this.auth.clinica()?.id ?? '';
    return forkJoin({
      rts: this.http.get<ResponsavelTecnico[]>(`${this.api}/responsaveisTecnicos`, { params: { clinicaId } }),
      usuarios: this.http.get<UsuarioResumo[]>(`${this.api}/usuarios`),
    }).pipe(map(({ rts, usuarios }) => {
      const atual = rts.find(r => !r.vigenciaFim);
      const u = atual && usuarios.find(x => x.id === atual.usuarioId);
      return atual && u ? { nome: u.nome, crmv: u.crmv ? `CRMV-${u.crmv.uf} ${u.crmv.numero}` : '—', artNumero: atual.artNumero, artValidade: atual.artValidade, vigenciaInicio: atual.vigenciaInicio } : null;
    }));
  }

  private catalogo(): Observable<Catalogo> {
    return forkJoin({
      animais: this.http.get<Animal[]>(`${this.api}/animais`),
      responsaveis: this.http.get<Responsavel[]>(`${this.api}/responsaveis`),
    }).pipe(map(({ animais, responsaveis }) => {
      const an = new Map(animais.map(a => [a.id, a])), rs = new Map(responsaveis.map(r => [r.id, r]));
      return {
        animal: (id: number) => an.get(id)!,
        responsavel: (id: number) => rs.get(id)!,
        especie: (a: Animal) => [nomeEspecie(a), a.raca].filter(Boolean).join(' · '),
      };
    }));
  }
}

function mapearRetorno(x: RetornoRow, c: Catalogo): Retorno {
  const an = c.animal(x.animalId), t = c.responsavel(an.responsavelId);
  return {
    animalId: an.id, animal: an.nome, responsavel: t.nome, telefone: t.telefone, atrasado: x.atrasoDias > 0,
    quando: x.atrasoDias > 0 ? `atrasado ${x.atrasoDias} ${x.atrasoDias === 1 ? 'dia' : 'dias'}` : `hoje, ${x.horario}`,
  };
}

function haTempo(min: number): string {
  if (min < 60) return `há ${min} min`;
  if (min < 1440) { const h = Math.floor(min / 60), m = min % 60; return m ? `há ${h} h ${m} min` : `há ${h} h`; }
  const d = Math.floor(min / 1440);
  return d === 1 ? 'ontem' : `há ${d} dias`;
}
