import { Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { InformeTecnico } from '../models/informe-tecnico.model';
import { environment } from '../../../environments/environment';

@Injectable({
    providedIn: 'root'
})
export class InformesTecnicosService {
    private readonly API = `${environment.apiUrl}/api/informes-tecnicos`;

    constructor(private http: HttpClient) { }

    getBySala(sala: string): Observable<InformeTecnico[]> {
        const params = new HttpParams().set('sala', sala);
        return this.http.get<InformeTecnico[]>(this.API, { params });
    }

    getById(id: number): Observable<InformeTecnico> {
        return this.http.get<InformeTecnico>(`${this.API}/${id}`);
    }

    create(data: Omit<InformeTecnico, 'id_informe'>): Observable<InformeTecnico> {
        return this.http.post<InformeTecnico>(this.API, this.preparePayload(data));
    }

    update(id: number, data: Partial<InformeTecnico>): Observable<InformeTecnico> {
        return this.http.put<InformeTecnico>(`${this.API}/${id}`, this.preparePayload(data));
    }

    delete(id: number): Observable<any> {
        return this.http.delete<any>(`${this.API}/${id}`);
    }

    private preparePayload(data: Partial<InformeTecnico>): Partial<InformeTecnico> {
        const fecha = typeof data.fecha === 'string' ? data.fecha.split('T')[0] : '';
        const parsedIdUnidad = data.id_unidad != null ? Number(data.id_unidad) : NaN;
        const hasValidIdUnidad = !isNaN(parsedIdUnidad) && parsedIdUnidad > 0;

        return {
            sala: (data.sala || '').trim(),
            fecha,
            id_unidad: hasValidIdUnidad ? parsedIdUnidad : null,
            unidad_texto: hasValidIdUnidad ? null : ((data.unidad_texto || '').trim() || null),
            objetivo: (data.objetivo || '').trim(),
            desarrollo: data.desarrollo || '',
            tecnico_responsable: (data.tecnico_responsable || '').trim(),
            conclusiones: data.conclusiones || ''
        };
    }
}
