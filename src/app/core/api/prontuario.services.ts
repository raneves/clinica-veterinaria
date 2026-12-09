import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { Atendimento, Exame, NovaPrescricao, NovaVacina, NovoAtendimento, NovoExame, Prescricao, Vacina } from '../models/clinica.models';
import { CrudService } from './crud.service';

@Injectable({ providedIn: 'root' })
export class AtendimentoService extends CrudService<Atendimento, NovoAtendimento> { protected readonly recurso = 'atendimentos'; }
@Injectable({ providedIn: 'root' })
export class PrescricaoService extends CrudService<Prescricao, NovaPrescricao> { protected readonly recurso = 'prescricoes'; }
@Injectable({ providedIn: 'root' })
export class ExameService extends CrudService<Exame, NovoExame> {
  protected readonly recurso = 'exames';
  /** RF-50: novo exame já com os resultados enviados (ids de arquivos). Pelo atendimento, herda paciente e data. */
  criarComAnexos(dados: Partial<NovoExame> & { nome: string }, arquivoIds: string[]): Observable<Exame> {
    return this.http.post<Exame>(this.url, { ...dados, anexos: arquivoIds });
  }
  anexar(exameId: number, arquivoIds: string[]): Observable<Exame> { return this.http.post<Exame>(`${this.url}/${exameId}/anexos`, { arquivoIds }); }
  /** Tira o anexo do exame (o arquivo continua guardado e a remoção fica no histórico). */
  removerAnexo(exameId: number, arquivoId: string): Observable<Exame> { return this.http.delete<Exame>(`${this.url}/${exameId}/anexos/${arquivoId}`); }
}
@Injectable({ providedIn: 'root' })
export class VacinaService extends CrudService<Vacina, NovaVacina> { protected readonly recurso = 'vacinas'; }
