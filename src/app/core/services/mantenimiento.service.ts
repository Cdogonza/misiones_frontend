import { Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { Mantenimiento } from '../models/mantenimiento.model';
import { environment } from '../../../environments/environment';

@Injectable({
    providedIn: 'root'
})
export class MantenimientoService {
    private readonly API = `${environment.apiUrl}/api/mantenimiento`;

    constructor(private http: HttpClient) { }

    getAll(filters?: any): Observable<Mantenimiento[]> {
        let params = new HttpParams();
        if (filters) {
            Object.keys(filters).forEach(key => {
                if (filters[key]) {
                    params = params.append(key, filters[key]);
                }
            });
        }
        return this.http.get<Mantenimiento[]>(this.API, { params });
    }

    getById(id: number): Observable<Mantenimiento> {
        return this.http.get<Mantenimiento>(`${this.API}/${id}`);
    }

    private prepareData(data: any): any {
        const payload = { ...data };
        
        // Eliminar propiedades exclusivas de la UI que causan error en el backend
        delete payload.isGroupHeader;
        delete payload.hasMultiple;
        delete payload.isExpanded;
        delete payload.groupCount;
        delete payload.rowSpan; // por las dudas si hay algo mas
        delete payload.isGroupChild;
        delete payload.id_mantenimiento;

        if (payload.fecha_entrada && typeof payload.fecha_entrada === 'string') {
            payload.fecha_entrada = payload.fecha_entrada.split('T')[0];
        }
        if (payload.fecha_final && typeof payload.fecha_final === 'string') {
            payload.fecha_final = payload.fecha_final.split('T')[0];
        }
        return payload;
    }

    create(data: Mantenimiento): Observable<Mantenimiento> {
        return this.http.post<Mantenimiento>(this.API, this.prepareData(data));
    }

    update(id: number, data: Partial<Mantenimiento>): Observable<Mantenimiento> {
        return this.http.put<Mantenimiento>(`${this.API}/${id}`, this.prepareData(data));
    }

    delete(id: number): Observable<void> {
        return this.http.delete<void>(`${this.API}/${id}`);
    }

    // --- Repuestos de Mantenimiento ---

    getRepuestosByMantenimiento(id: number): Observable<any[]> {
        return this.http.get<any[]>(`${this.API}/${id}/repuestos`);
    }

    saveRepuestosMantenimiento(id: number, repuestos: any[], tecnico: string, total: number): Observable<any> {
        return this.http.post(`${this.API}/${id}/repuestos`, { repuestos, tecnico, total });
    }

    deleteRepuestosMantenimiento(id: number): Observable<any> {
        return this.http.delete(`${this.API}/${id}/repuestos`);
    }
}
