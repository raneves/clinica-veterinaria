import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  AlunoOpcao, FiltroRelatorio, RelatorioAcademico, RelatorioAcompanhamento, RelatorioAluno, RelatorioClinico, RelatorioDocente,
  RelatorioOrigem, RelatorioProducao,
} from '../models/relatorio.models';

/** Relatórios e indicadores (RF-32 a RF-38), calculados pela API a partir dos atendimentos. */
@Injectable({ providedIn: 'root' })
export class RelatorioService {
  private readonly http = inject(HttpClient);
  private readonly api = `${environment.apiUrl}/relatorios`;

  producao(f: FiltroRelatorio): Observable<RelatorioProducao> { return this.get('producao', f); }
  clinicos(f: FiltroRelatorio): Observable<RelatorioClinico> { return this.get('clinicos', f); }
  acompanhamento(f: FiltroRelatorio): Observable<RelatorioAcompanhamento> { return this.get('acompanhamento', f); }
  academico(f: FiltroRelatorio): Observable<RelatorioAcademico> { return this.get('academico', f); }
  origem(f: FiltroRelatorio): Observable<RelatorioOrigem> { return this.get('origem', f); }
  docente(f: FiltroRelatorio): Observable<RelatorioDocente> { return this.get('docente', f); }
  alunos(): Observable<AlunoOpcao[]> { return this.http.get<AlunoOpcao[]>(`${this.api}/alunos`); }
  /** O aluno logado recebe sempre os próprios atendimentos (a API ignora `alunoId`). */
  aluno(alunoId: number | null, f: FiltroRelatorio): Observable<RelatorioAluno> {
    return this.get('aluno', f, alunoId ? { alunoId: String(alunoId) } : {});
  }

  private get<T>(nome: string, f: FiltroRelatorio, extra: Record<string, string> = {}): Observable<T> {
    let p = new HttpParams({ fromObject: extra });
    if (f.clinicaId) p = p.set('clinicaId', f.clinicaId);
    if (f.de) p = p.set('de', f.de);
    if (f.ate) p = p.set('ate', f.ate);
    if (f.especieId) p = p.set('especieId', f.especieId);
    return this.http.get<T>(`${this.api}/${nome}`, { params: p });
  }
}
