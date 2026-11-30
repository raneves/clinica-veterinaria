import { HttpClient, HttpParams } from '@angular/common/http';
import { inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { environment } from '../../../environments/environment';

export interface Pagina<T> { itens: T[]; total: number; }
export interface ConsultaLista {
  q?: string; pagina?: number; tamanho?: number; ordenarPor?: string; ordem?: 'asc' | 'desc';
  filtros?: Record<string, string | number | boolean>;
}

/**
 * Base REST dos cadastros. Hoje fala com o json-server (`_page`, `_limit`, `_sort`, `q`, `X-Total-Count`).
 * Ao migrar para a API real, o contrato esperado é: GET /recurso (lista + total), GET/POST/PUT/DELETE /recurso/:id.
 * Se os nomes de parâmetros forem outros, ajuste só `parametros()` e `listar()` aqui.
 */
export abstract class CrudService<T extends { id: number }, N = Omit<T, 'id'>> {
  protected readonly http = inject(HttpClient);
  protected abstract readonly recurso: string;
  protected get url(): string { return `${environment.apiUrl}/${this.recurso}`; }

  listar(consulta: ConsultaLista = {}): Observable<Pagina<T>> {
    return this.http.get<T[]>(this.url, { params: this.parametros(consulta), observe: 'response' }).pipe(
      map(r => ({ itens: r.body ?? [], total: Number(r.headers.get('X-Total-Count') ?? r.body?.length ?? 0) })),
    );
  }
  obter(id: number | string): Observable<T> { return this.http.get<T>(`${this.url}/${id}`); }
  criar(dados: N): Observable<T> { return this.http.post<T>(this.url, dados); }
  atualizar(id: number, dados: N): Observable<T> { return this.http.put<T>(`${this.url}/${id}`, { ...dados, id }); }
  remover(id: number): Observable<void> { return this.http.delete<void>(`${this.url}/${id}`); }

  protected parametros(c: ConsultaLista): HttpParams {
    let p = new HttpParams();
    if (c.q) p = p.set('q', c.q);
    if (c.pagina) p = p.set('_page', c.pagina).set('_limit', c.tamanho ?? 10);
    if (c.ordenarPor) p = p.set('_sort', c.ordenarPor).set('_order', c.ordem ?? 'asc');
    for (const [k, v] of Object.entries(c.filtros ?? {})) p = p.set(k, String(v));
    return p;
  }
}
