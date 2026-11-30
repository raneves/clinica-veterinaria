import { HttpParams } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable, map, of, switchMap } from 'rxjs';
import { environment } from '../../../environments/environment';
import { Animal, AnimalComResponsavel, NovoAnimal, Responsavel } from '../models/clinica.models';
import { ConsultaLista, CrudService, Pagina } from './crud.service';

/** Pacientes (animais). */
@Injectable({ providedIn: 'root' })
export class AnimalService extends CrudService<Animal, NovoAnimal> {
  protected readonly recurso = 'animais';

  /** Lista de pacientes já com o responsável de cada um (uma consulta extra, só dos ids da página). */
  listarComResponsavel(consulta: ConsultaLista = {}): Observable<Pagina<AnimalComResponsavel>> {
    return this.listar(consulta).pipe(
      switchMap(pagina => {
        const ids = [...new Set(pagina.itens.map(a => a.responsavelId))];
        if (!ids.length) return of({ ...pagina, itens: [] as AnimalComResponsavel[] });
        const params = ids.reduce((p, id) => p.append('id', id), new HttpParams());
        return this.http.get<Responsavel[]>(`${environment.apiUrl}/responsaveis`, { params }).pipe(
          map(rs => {
            const porId = new Map(rs.map(r => [r.id, r]));
            return { ...pagina, itens: pagina.itens.map(a => ({ ...a, responsavel: porId.get(a.responsavelId)! })) };
          }),
        );
      }),
    );
  }
}
