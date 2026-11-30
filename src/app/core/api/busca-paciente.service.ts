import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { Escopo, ResultadoBusca } from '../models/paciente.models';

/** Busca de paciente por responsável, animal ou telefone (RF-03). */
@Injectable({ providedIn: 'root' })
export class BuscaPacienteService {
  private readonly http = inject(HttpClient);
  private readonly api = environment.apiUrl;

  buscar(q: string, escopo: Escopo): Observable<ResultadoBusca[]> {
    return this.http.get<ResultadoBusca[]>(`${this.api}/pacientes/busca`, { params: { q, escopo } });
  }
  recentes(): Observable<string[]> {
    return this.http.get<string[]>(`${this.api}/pacientes/recentes`);
  }
}
