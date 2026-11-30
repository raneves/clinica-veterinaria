import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, shareReplay } from 'rxjs';
import { environment } from '../../../environments/environment';
import { Especie, Raca } from '../models/clinica.models';

/** Espécies e raças em lista (RF-02 v1.1). Só itens ativos aparecem nos formulários (RF-42). */
@Injectable({ providedIn: 'root' })
export class EspecieService {
  private readonly http = inject(HttpClient);
  private readonly api = environment.apiUrl;

  readonly especies$: Observable<Especie[]> = this.http
    .get<Especie[]>(`${this.api}/especies`, { params: { ativo: true, _sort: 'ordem' } })
    .pipe(shareReplay({ bufferSize: 1, refCount: false }));

  racas(especieId: number): Observable<Raca[]> {
    const params = new HttpParams().set('especieId', especieId).set('ativo', true).set('_sort', 'nome');
    return this.http.get<Raca[]>(`${this.api}/racas`, { params });
  }
}
