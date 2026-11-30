import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, shareReplay } from 'rxjs';
import { environment } from '../../../environments/environment';
import { Dominios } from '../models/clinica.models';

/** Listas de apoio dos formulários (UFs, espécies, status...), mantidas no servidor e carregadas uma vez. */
@Injectable({ providedIn: 'root' })
export class DominioService {
  private readonly http = inject(HttpClient);
  readonly dominios$: Observable<Dominios> = this.http.get<Dominios>(`${environment.apiUrl}/dominios`).pipe(shareReplay({ bufferSize: 1, refCount: false }));
}
