// Consulta de endereço pelo CEP (RF-01). Usa o ViaCEP, serviço público e gratuito (única chamada fora da API da clínica).
import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, map, of, catchError } from 'rxjs';

export interface Endereco { logradouro: string; bairro: string; municipio: string; uf: string; }

@Injectable({ providedIn: 'root' })
export class CepService {
  private readonly http = inject(HttpClient);

  buscar(cep: string): Observable<Endereco | null> {
    const digitos = cep.replace(/\D/g, '');
    if (digitos.length !== 8) return of(null);
    return this.http.get<{ logradouro: string; bairro: string; localidade: string; uf: string; erro?: boolean }>(
      `https://viacep.com.br/ws/${digitos}/json/`,
    ).pipe(
      map(r => (r.erro ? null : { logradouro: r.logradouro, bairro: r.bairro, municipio: r.localidade, uf: r.uf })),
      catchError(() => of(null)),
    );
  }
}
