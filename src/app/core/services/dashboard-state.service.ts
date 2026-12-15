import { Injectable } from '@angular/core';
import { Unidad } from '../models/data.model';
import { Inspeccion } from '../models/inspeccion.model';

export interface DashboardState {
    searchText: string;
    selectedUnidad: Unidad | null;
    serieSearchText: string;
    activeSerieFilter: string;
    unidades: Unidad[];
    inspecciones: Inspeccion[];
    tableSearchText: string;
}

@Injectable({
    providedIn: 'root'
})
export class DashboardStateService {

    private state: DashboardState = {
        searchText: '',
        selectedUnidad: null,
        serieSearchText: '',
        activeSerieFilter: '',
        unidades: [],
        inspecciones: [],
        tableSearchText: ''
    };

    getState(): DashboardState {
        return this.state;
    }

    patch(partial: Partial<DashboardState>): void {
        this.state = { ...this.state, ...partial };
    }

    reset(): void {
        this.state = {
            searchText: '',
            selectedUnidad: null,
            serieSearchText: '',
            activeSerieFilter: '',
            unidades: [],
            inspecciones: [],
            tableSearchText: ''
        };
    }
}
