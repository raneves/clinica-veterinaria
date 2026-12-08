import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, forkJoin, map, switchMap } from 'rxjs';
import { environment } from '../../../environments/environment';
import { Animal, AnimalResumo, Atendimento, Exame, Ficha, PesagemResumo, Prescricao, Responsavel, SinaisVitaisDoAnimal, Vacina } from '../models/clinica.models';

@Injectable({ providedIn: 'root' })
export class FichaService {
  private readonly http = inject(HttpClient);
  private readonly api = environment.apiUrl;

  carregar(animalId: number | string): Observable<Ficha> {
    return this.http.get<Animal>(`${this.api}/animais/${animalId}`).pipe(
      switchMap(animal =>
        forkJoin({
          responsavel: this.http.get<Responsavel>(`${this.api}/responsaveis/${animal.responsavelId}`),
          outrosAnimais: this.http
            .get<AnimalResumo[]>(`${this.api}/animais`, { params: { responsavelId: animal.responsavelId } })
            .pipe(map(lista => lista.filter(a => a.id !== animal.id))),
          atendimentos: this.doAnimal<Atendimento>('atendimentos', animal.id),
          prescricoes: this.doAnimal<Prescricao>('prescricoes', animal.id),
          exames: this.doAnimal<Exame>('exames', animal.id),
          vacinas: this.doAnimal<Vacina>('vacinas', animal.id),
          sinaisVitais: this.http.get<SinaisVitaisDoAnimal>(`${this.api}/animais/${animal.id}/sinais-vitais`),
          pesagens: this.http.get<PesagemResumo[]>(`${this.api}/pesagens`, { params: { animalId: animal.id, _sort: 'dataHora', _order: 'asc' } }),
        }).pipe(map(r => ({ animal, ...r }))),
      ),
    );
  }

  private doAnimal<T>(recurso: string, animalId: number): Observable<T[]> {
    return this.http.get<T[]>(`${this.api}/${recurso}`, { params: { animalId, _sort: 'data', _order: 'desc' } });
  }
}
