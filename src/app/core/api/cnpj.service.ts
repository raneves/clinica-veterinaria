// Consulta de empresa pelo CNPJ (RF-01 v1.1). Usa a BrasilAPI, serviço público e gratuito, só para conferência na tela:
// o resultado NÃO é salvo no cadastro (o modelo v1.1 guarda apenas o CNPJ). Os sócios (QSA) são ignorados de propósito:
// são dados pessoais de terceiros e não são necessários ao cadastro.
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, map, of } from 'rxjs';

const URL_CNPJ = 'https://brasilapi.com.br/api/cnpj/v1';

export interface EmpresaCnpj {
  cnpj: string; razaoSocial: string; nomeFantasia: string; situacao: string; dataSituacao: string;
  naturezaJuridica: string; porte: string; abertura: string; atividade: string;
  logradouro: string; numero: string; complemento: string; bairro: string; cep: string; municipio: string; uf: string;
}
export type ResultadoCnpj = { tipo: 'ok'; empresa: EmpresaCnpj } | { tipo: 'nao-encontrado' } | { tipo: 'indisponivel' };

/** Campos usados da resposta da BrasilAPI (v1). */
interface RespostaBrasilApi {
  cnpj?: string; razao_social?: string; nome_fantasia?: string; descricao_situacao_cadastral?: string; data_situacao_cadastral?: string;
  natureza_juridica?: string; porte?: string; descricao_porte?: string; data_inicio_atividade?: string; cnae_fiscal_descricao?: string;
  descricao_tipo_logradouro?: string; logradouro?: string; numero?: string; complemento?: string; bairro?: string; cep?: string | number;
  municipio?: string; uf?: string;
}

@Injectable({ providedIn: 'root' })
export class CnpjService {
  private readonly http = inject(HttpClient);

  /** `cnpj` só com 14 dígitos. Falha de rede ou limite de uso viram "indisponível" (não bloqueiam o cadastro). */
  consultar(cnpj: string): Observable<ResultadoCnpj> {
    return this.http.get<RespostaBrasilApi>(`${URL_CNPJ}/${cnpj}`).pipe(
      map((r): ResultadoCnpj => ({
        tipo: 'ok',
        empresa: {
          cnpj: String(r.cnpj ?? cnpj), razaoSocial: r.razao_social ?? '', nomeFantasia: r.nome_fantasia ?? '',
          situacao: r.descricao_situacao_cadastral ?? '', dataSituacao: r.data_situacao_cadastral ?? '',
          naturezaJuridica: r.natureza_juridica ?? '', porte: r.porte ?? r.descricao_porte ?? '',
          abertura: r.data_inicio_atividade ?? '', atividade: r.cnae_fiscal_descricao ?? '',
          logradouro: [r.descricao_tipo_logradouro, r.logradouro].filter(Boolean).join(' '), numero: r.numero ?? '',
          complemento: r.complemento ?? '', bairro: r.bairro ?? '', cep: String(r.cep ?? '').replace(/\D/g, ''),
          municipio: r.municipio ?? '', uf: r.uf ?? '',
        },
      })),
      catchError((e: HttpErrorResponse) => of<ResultadoCnpj>(e.status === 404 || e.status === 400 ? { tipo: 'nao-encontrado' } : { tipo: 'indisponivel' })),
    );
  }
}
