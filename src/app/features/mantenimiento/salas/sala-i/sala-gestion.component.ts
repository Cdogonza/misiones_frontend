import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink, ActivatedRoute } from '@angular/router';
import { AuthService } from '../../../../core/services/auth.service';
import { DataService } from '../../../../core/services/data.service';
import { MantenimientoService } from '../../../../core/services/mantenimiento.service';
import { InformesTecnicosService } from '../../../../core/services/informes-tecnicos.service';
import { PresupuestosService } from '../../../../core/services/presupuestos.service';
import { RepuestosService } from '../../../../core/services/repuestos.service';
import { PdfService } from '../../../../core/services/pdf.service';
import { Mantenimiento } from '../../../../core/models/mantenimiento.model';
import { InformeTecnico } from '../../../../core/models/informe-tecnico.model';
import { Presupuesto } from '../../../../core/models/presupuesto.model';
import { Repuesto } from '../../../../core/models/repuesto.model';
import { UserProfile } from '../../../../core/models/user.model';
import { Unidad } from '../../../../core/models/data.model';
import { forkJoin, concat } from 'rxjs';

@Component({
    selector: 'app-sala-gestion',
    standalone: true,
    imports: [CommonModule, FormsModule, RouterLink],
    templateUrl: './sala-gestion.component.html',
    styleUrl: './sala-gestion.component.scss'
})
export class SalaGestionComponent implements OnInit {
    profile: UserProfile = { idusuario: 0, username: '', email: '' };
    mantenimientos: Mantenimiento[] = [];
    allMantenimientos: Mantenimiento[] = [];
    expandedBoletas: Set<string> = new Set();
    loading = false;
    searchText = '';
    searchBoletaText = '';
    searchUnidadText = '';
    searchUnidadSuggestions: Unidad[] = [];
    showSearchUnidadSuggestions = false;
    unidades: Unidad[] = [];
    activeFilter: 'activos' | 'inactivos' | 'informes' | 'presupuestos' = 'activos';
    selectedMantenimientos: Set<number> = new Set();
    currentPage = 1;
    pageSize = 6;
    now: Date = new Date();
    salaName = '';

    // Informes Técnicos independientes de la sala
    informesTecnicos: InformeTecnico[] = [];
    loadingInformes = false;
    searchInformeText = '';

    // Presupuestos de la sala (independientes y vinculados a informes)
    presupuestos: Presupuesto[] = [];
    loadingPresupuestos = false;
    searchPresupuestoText = '';
    
    // Modal state
    showModal = false;
    currentRecord: Mantenimiento = this.getEmptyRecord();

    // Budget Modal state
    showBudgetModal = false;
    budgetItems: any[] = [];
    availableRepuestos: Repuesto[] = [];
    searchRepuestoText = '';
    budgetTecnico = '';

    // Manual Repuesto state
    showManualForm = false;
    manualRepuesto: Repuesto = { nombre: '', descripcion: '', costo: 0, stock: 1, moneda: '$U' };

    // New Budget Screen state
    isBudgetScreenOpen = false;
    budgetBoletaId = '';
    budgetEquipos: any[] = [];
    budgetTecnicoGlobal = '';

    // Finish Modal state
    showFinishModal = false;
    finishDesc = '';

    // Boleta Unification state
    selectedBoletaEquipos: Set<number> = new Set();
    boletaSiblingEquipos: Mantenimiento[] = [];

    constructor(
        public auth: AuthService,
        private mantenimientoService: MantenimientoService,
        private informesTecnicosService: InformesTecnicosService,
        private presupuestosService: PresupuestosService,
        private dataService: DataService,
        private repuestosService: RepuestosService,
        private pdfService: PdfService,
        private router: Router,
        private route: ActivatedRoute
    ) { }

    ngOnInit(): void {
        this.salaName = this.route.snapshot.data['sala'] || 'SALA I';
        const tabParam = this.route.snapshot.queryParamMap.get('tab');
        if (tabParam === 'informes' || tabParam === 'presupuestos') {
            this.activeFilter = tabParam;
        }
        this.loadProfileAndCheckAccess();
        this.loadData();
        this.loadUnidades();
        this.loadInformesTecnicos();
        this.loadPresupuestos();
    }

    loadProfileAndCheckAccess(): void {
        this.auth.getProfile().subscribe({
            next: (data) => {
                this.profile = data;
                this.validateOffice(data.oficina);
            },
            error: () => { 
                console.error('Error al cargar perfil.');
                this.router.navigate(['/login']);
            }
        });
    }

    validateOffice(oficina?: string): void {
        if (!oficina) {
            this.router.navigate(['/dashboard']);
            return;
        }

        const isSuperAdmin = this.auth.isSuperAdmin();
        const isJefatura = this.auth.isJefatura();
        
        // El usuario solo puede entrar si es de esta sala exactamente, o es Jefatura/SuperAdmin (case-insensitive)
        const isUserOficina = oficina.toLowerCase().trim() === this.salaName.toLowerCase().trim();

        if (!isUserOficina && !isJefatura && !isSuperAdmin) {
            alert(`Acceso denegado: Esta pantalla es exclusiva para ${this.salaName}.`);
            this.router.navigate(['/selector']);
        }
    }

    getEmptyRecord(): Mantenimiento {
        return {
            fecha_entrada: '',
            cantidad: 1,
            equipo: '',
            marca: '',
            nro_serie: '',
            procedencia: '',
            entrega: '',
            recibe: '',
            tel_contacto: '',
            correo_electronico: '',
            calidad: '',
            ubicacion: this.salaName || 'SALA I',
            estado: 'Pendiente',
            presupuesto: '',
            tecnico: '',
            desc_final: '',
            fecha_final: '1000-01-01'
        };
    }

    loadData(): void {
        this.loading = true;
        this.selectedMantenimientos.clear();
        this.mantenimientoService.getAll().subscribe({
            next: (data) => {
                this.allMantenimientos = data;
                // FILTRO: Equipos asignados a la sala correspondiente,
                // O equipos que pertenezcan a una boleta que tiene al menos un equipo en esta sala
                const cleanSala = this.salaName.toLowerCase().trim();
                const roomMantenimientos = data.filter(m => m.ubicacion.toLowerCase().trim() === cleanSala);
                const roomBoletas = new Set(roomMantenimientos.map(m => m.id_boleta).filter(Boolean));

                this.mantenimientos = data.filter(m => 
                    m.ubicacion.toLowerCase().trim() === cleanSala ||
                    (m.id_boleta && roomBoletas.has(m.id_boleta))
                );
                this.loading = false;
            },
            error: (err) => {
                console.error('Error al cargar mantenimientos:', err);
                this.loading = false;
            }
        });
    }

    verBoletaIngreso(boletaId: string): void {
        const equipos = this.allMantenimientos.filter(m => m.id_boleta === boletaId);
        if (equipos.length > 0) {
            this.pdfService.generateMantenimientoBoletaPDF(equipos);
        }
    }

    toggleBoleta(boletaId?: string): void {
        if (!boletaId) return;
        if (this.expandedBoletas.has(boletaId)) {
            this.expandedBoletas.delete(boletaId);
        } else {
            this.expandedBoletas.add(boletaId);
        }
    }

    get displayMantenimientos(): any[] {
        const filtered = this.filteredMantenimientos;
        const grouped: { [key: string]: Mantenimiento[] } = {};
        const boletaOrder: string[] = [];
        
        filtered.forEach(m => {
            const key = m.id_boleta || `SINGLE-${m.id_mantenimiento}`;
            if (!grouped[key]) {
                grouped[key] = [];
                boletaOrder.push(key);
            }
            grouped[key].push(m);
        });

        // Paginar las Boletas (Grupos)
        const totalBoletas = boletaOrder.length;
        const startIndex = (this.currentPage - 1) * this.pageSize;
        const pagedBoletaKeys = boletaOrder.slice(startIndex, startIndex + this.pageSize);

        const rows: any[] = [];
        pagedBoletaKeys.forEach(key => {
            const items = grouped[key];
            const isExpanded = this.expandedBoletas.has(key);
            
            rows.push({
                ...items[0],
                isGroupHeader: true,
                hasMultiple: items.length > 1,
                isExpanded: isExpanded,
                groupCount: items.length
            });

            if (isExpanded && items.length > 1) {
                for (let i = 1; i < items.length; i++) {
                    rows.push({
                        ...items[i],
                        isGroupChild: true
                    });
                }
            }
        });

        return rows;
    }

    get filteredMantenimientos(): Mantenimiento[] {
        let result = this.mantenimientos;
        
        // 1. Filtrar por estado
        if (this.activeFilter === 'activos') {
            result = result.filter(m => m.estado !== 'DEVUELTO');
        } else {
            result = result.filter(m => m.estado === 'DEVUELTO');
        }

        // 2. Filtrar por texto
        if (this.searchText) {
            const search = this.searchText.toLowerCase();
            result = result.filter(m =>
                m.equipo.toLowerCase().includes(search) ||
                m.procedencia.toLowerCase().includes(search) ||
                m.nro_serie.toLowerCase().includes(search) ||
                m.id_mantenimiento?.toString().includes(search)
            );
        }
        
        // 3. Filtrar por boleta
        if (this.searchBoletaText) {
            const searchBoleta = this.searchBoletaText.toLowerCase();
            result = result.filter(m => 
                m.id_boleta?.toLowerCase().includes(searchBoleta)
            );
        }

        // 4. Filtrar por unidad
        if (this.searchUnidadText) {
            const searchUnidad = this.searchUnidadText.toLowerCase().trim();
            result = result.filter(m => 
                m.procedencia && m.procedencia.toLowerCase().includes(searchUnidad)
            );
        }
        
        return result;
    }

    loadUnidades(): void {
        this.dataService.getUnidades().subscribe({
            next: (data) => {
                this.unidades = data;
            },
            error: (err) => console.error('Error al cargar unidades en sala:', err)
        });
    }

    onSearchUnidadInput(): void {
        this.currentPage = 1;
        const val = this.searchUnidadText?.toLowerCase().trim() || '';
        if (val.length < 1) {
            this.searchUnidadSuggestions = [];
            this.showSearchUnidadSuggestions = false;
            return;
        }

        this.searchUnidadSuggestions = this.unidades.filter(u =>
            u.nombre_de_la_unidad?.toLowerCase().includes(val) ||
            u.unidad?.toLowerCase().includes(val)
        ).slice(0, 10);

        this.showSearchUnidadSuggestions = this.searchUnidadSuggestions.length > 0;
    }

    onSearchUnidadBlur(): void {
        setTimeout(() => {
            this.showSearchUnidadSuggestions = false;
        }, 200);
    }

    selectSearchUnidad(u: Unidad): void {
        this.searchUnidadText = u.nombre_de_la_unidad || u.unidad;
        this.showSearchUnidadSuggestions = false;
        this.currentPage = 1;
    }

    clearSearchUnidad(): void {
        this.searchUnidadText = '';
        this.searchUnidadSuggestions = [];
        this.showSearchUnidadSuggestions = false;
        this.currentPage = 1;
    }

    applyFilter(filter?: 'activos' | 'inactivos' | 'informes' | 'presupuestos'): void {
        if (filter) {
            this.activeFilter = filter;
            this.currentPage = 1;
            this.selectedMantenimientos.clear();
            if (filter === 'informes') {
                this.loadInformesTecnicos();
            } else if (filter === 'presupuestos') {
                this.loadPresupuestos();
            }
        }
    }

    // ── Informes Técnicos independientes ───────────────────────────────────

    loadInformesTecnicos(): void {
        if (!this.salaName) return;
        this.loadingInformes = true;
        this.informesTecnicosService.getBySala(this.salaName).subscribe({
            next: (data) => {
                this.informesTecnicos = Array.isArray(data) ? data : [];
                this.loadingInformes = false;
            },
            error: (err) => {
                console.error('Error al cargar informes técnicos:', err);
                this.loadingInformes = false;
            }
        });
    }

    get filteredInformesTecnicos(): InformeTecnico[] {
        const search = (this.searchInformeText || '').trim().toLowerCase();
        if (!search) return this.informesTecnicos;

        return this.informesTecnicos.filter(inf =>
            (inf.objetivo?.toLowerCase().includes(search) || false) ||
            (inf.tecnico_responsable?.toLowerCase().includes(search) || false) ||
            (this.getInformeUnidadLabel(inf).toLowerCase().includes(search)) ||
            (inf.fecha?.toLowerCase().includes(search) || false) ||
            String(inf.id_informe || '').includes(search)
        );
    }

    getInformeUnidadLabel(inf: InformeTecnico): string {
        if (inf.unidad && inf.nombre_de_la_unidad) {
            return `${inf.unidad} - ${inf.nombre_de_la_unidad}`;
        }
        if (inf.nombre_de_la_unidad) return inf.nombre_de_la_unidad;
        if (inf.unidad_texto) return inf.unidad_texto;
        if (inf.unidad) return inf.unidad;
        if (inf.id_unidad != null && Number(inf.id_unidad) > 0) {
            const found = this.unidades.find(u => Number(u.codigo_unidad) === Number(inf.id_unidad));
            if (found) {
                return found.unidad ? `${found.unidad} - ${found.nombre_de_la_unidad}` : found.nombre_de_la_unidad;
            }
            return `Unidad #${inf.id_unidad}`;
        }
        return 'Sin unidad';
    }

    goToNuevoInformeTecnico(): void {
        const cleanUrl = this.router.url.split('?')[0];
        this.router.navigate(['/mantenimiento/informe-tecnico/nuevo'], {
            queryParams: { sala: this.salaName, returnUrl: cleanUrl }
        });
    }

    goToEditarInformeTecnico(inf: InformeTecnico): void {
        if (!inf.id_informe) return;
        const cleanUrl = this.router.url.split('?')[0];
        this.router.navigate(['/mantenimiento/informe-tecnico', inf.id_informe], {
            queryParams: { sala: this.salaName, returnUrl: cleanUrl }
        });
    }

    downloadInformeTecnicoPdf(inf: InformeTecnico): void {
        const foundUnidad = inf.id_unidad != null && Number(inf.id_unidad) > 0
            ? this.unidades.find(u => Number(u.codigo_unidad) === Number(inf.id_unidad))
            : undefined;
        this.pdfService.generateInformeTecnicoIndependientePDF({
            ...inf,
            unidad: inf.unidad || foundUnidad?.unidad || '',
            nombre_de_la_unidad: inf.nombre_de_la_unidad || inf.unidad_texto || foundUnidad?.nombre_de_la_unidad || ''
        });
    }

    deleteInformeTecnico(inf: InformeTecnico): void {
        if (!inf.id_informe) return;
        if (!confirm(`¿Estás seguro de eliminar el Informe Técnico #${inf.id_informe} ("${inf.objetivo}")?`)) {
            return;
        }
        this.informesTecnicosService.delete(inf.id_informe).subscribe({
            next: () => {
                this.loadInformesTecnicos();
            },
            error: (err) => {
                alert('Error al eliminar el informe técnico: ' + (err?.error?.message || 'Error de servidor'));
            }
        });
    }

    // ── Presupuestos de la Sala (independientes y vinculados) ──────────────

    loadPresupuestos(): void {
        if (!this.salaName) return;
        this.loadingPresupuestos = true;
        this.presupuestosService.getBySala(this.salaName).subscribe({
            next: (data) => {
                this.presupuestos = Array.isArray(data) ? data : [];
                this.loadingPresupuestos = false;
            },
            error: (err) => {
                console.error('Error al cargar presupuestos:', err);
                this.loadingPresupuestos = false;
            }
        });
    }

    get filteredPresupuestos(): Presupuesto[] {
        const search = (this.searchPresupuestoText || '').trim().toLowerCase();
        if (!search) return this.presupuestos;

        return this.presupuestos.filter(p =>
            (p.tecnico_responsable?.toLowerCase().includes(search) || false) ||
            (p.descripcion?.toLowerCase().includes(search) || false) ||
            (this.getPresupuestoUnidadLabel(p).toLowerCase().includes(search)) ||
            (p.fecha?.toLowerCase().includes(search) || false) ||
            (p.moneda?.toLowerCase().includes(search) || false) ||
            String(p.id_presupuesto || '').includes(search) ||
            String(p.id_informe || '').includes(search)
        );
    }

    getPresupuestoUnidadLabel(p: Presupuesto): string {
        if (p.unidad && p.nombre_de_la_unidad) {
            return `${p.unidad} - ${p.nombre_de_la_unidad}`;
        }
        if (p.nombre_de_la_unidad) return p.nombre_de_la_unidad;
        if (p.unidad_texto) return p.unidad_texto;
        if (p.unidad) return p.unidad;
        if (p.id_unidad != null && Number(p.id_unidad) > 0) {
            const found = this.unidades.find(u => Number(u.codigo_unidad) === Number(p.id_unidad));
            if (found) {
                return found.unidad ? `${found.unidad} - ${found.nombre_de_la_unidad}` : found.nombre_de_la_unidad;
            }
            return `Unidad #${p.id_unidad}`;
        }
        return 'Sin unidad';
    }

    formatPresupuestoTotal(p: Presupuesto): string {
        const val = Number(p.total || 0).toLocaleString('es-UY', {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2
        });
        return `${p.moneda || '$U'} ${val}`;
    }

    goToNuevoPresupuesto(): void {
        const cleanUrl = this.router.url.split('?')[0];
        this.router.navigate(['/mantenimiento/presupuesto/nuevo'], {
            queryParams: { sala: this.salaName, returnUrl: cleanUrl }
        });
    }

    goToEditarPresupuesto(p: Presupuesto): void {
        if (!p.id_presupuesto) return;
        const cleanUrl = this.router.url.split('?')[0];
        this.router.navigate(['/mantenimiento/presupuesto', p.id_presupuesto], {
            queryParams: { sala: this.salaName, returnUrl: cleanUrl }
        });
    }

    goToInformeDesdePresupuesto(idInforme: number): void {
        const cleanUrl = this.router.url.split('?')[0];
        this.router.navigate(['/mantenimiento/informe-tecnico', idInforme], {
            queryParams: { sala: this.salaName, returnUrl: cleanUrl }
        });
    }

    downloadPresupuestoIndependientePdf(p: Presupuesto): void {
        if (!p.id_presupuesto) return;
        this.presupuestosService.getById(p.id_presupuesto).subscribe({
            next: (fullPresupuesto) => {
                const foundUnidad = fullPresupuesto.id_unidad != null && Number(fullPresupuesto.id_unidad) > 0
                    ? this.unidades.find(u => Number(u.codigo_unidad) === Number(fullPresupuesto.id_unidad))
                    : undefined;
                this.pdfService.generatePresupuestoIndependientePDF({
                    ...fullPresupuesto,
                    unidad: fullPresupuesto.unidad || foundUnidad?.unidad || '',
                    nombre_de_la_unidad: fullPresupuesto.nombre_de_la_unidad || fullPresupuesto.unidad_texto || foundUnidad?.nombre_de_la_unidad || ''
                });
            },
            error: () => {
                alert('Error al cargar el detalle del presupuesto para imprimir.');
            }
        });
    }

    deletePresupuesto(p: Presupuesto): void {
        if (!p.id_presupuesto) return;
        if (!confirm(`¿Estás seguro de eliminar el Presupuesto #${p.id_presupuesto}?`)) {
            return;
        }
        this.presupuestosService.delete(p.id_presupuesto).subscribe({
            next: () => {
                this.loadPresupuestos();
            },
            error: (err) => {
                alert('Error al eliminar el presupuesto: ' + (err?.error?.message || 'Error de servidor'));
            }
        });
    }

    get totalPages(): number {
        const filtered = this.filteredMantenimientos;
        const boletaCount = new Set(filtered.map(m => m.id_boleta || `SINGLE-${m.id_mantenimiento}`)).size;
        return Math.ceil(boletaCount / this.pageSize);
    }

    get pages(): number[] {
        const total = this.totalPages;
        if (total <= 7) {
            return Array.from({ length: total }, (_, i) => i + 1);
        }
        return Array.from({ length: total }, (_, i) => i + 1);
    }

    setPage(page: number): void {
        if (page >= 1 && page <= this.totalPages) {
            this.currentPage = page;
        }
    }

    nextPage(): void {
        if (this.currentPage < this.totalPages) {
            this.currentPage++;
        }
    }

    prevPage(): void {
        if (this.currentPage > 1) {
            this.currentPage--;
        }
    }

    toggleSelection(id: number): void {
        if (this.selectedMantenimientos.has(id)) {
            this.selectedMantenimientos.delete(id);
        } else {
            this.selectedMantenimientos.add(id);
        }
    }

    toggleAll(): void {
        if (this.selectedMantenimientos.size === this.filteredMantenimientos.length) {
            this.selectedMantenimientos.clear();
        } else {
            this.filteredMantenimientos.forEach(m => this.selectedMantenimientos.add(m.id_mantenimiento!));
        }
    }

    isAllSelected(): boolean {
        return this.filteredMantenimientos.length > 0 && 
               this.selectedMantenimientos.size === this.filteredMantenimientos.length;
    }

    onBulkEdit(): void {
        if (this.selectedMantenimientos.size === 0) return;
        const selectedIds = Array.from(this.selectedMantenimientos);
        const firstId = selectedIds[0];
        const firstItem = this.mantenimientos.find(m => m.id_mantenimiento === firstId);
        if (!firstItem) return;

        this.currentRecord = { ...firstItem };
        
        if (this.currentRecord.fecha_entrada) {
            this.currentRecord.fecha_entrada = this.currentRecord.fecha_entrada.split('T')[0];
        }
        if (this.currentRecord.fecha_final && this.currentRecord.fecha_final !== '1000-01-01') {
            this.currentRecord.fecha_final = this.currentRecord.fecha_final.split('T')[0];
        }

        this.selectedBoletaEquipos.clear();
        selectedIds.forEach(id => this.selectedBoletaEquipos.add(id));

        this.boletaSiblingEquipos = this.mantenimientos.filter(
            m => selectedIds.includes(m.id_mantenimiento!) && m.id_mantenimiento !== firstId
        );

        this.showModal = true;
    }

    onBulkFinish(): void {
        if (this.selectedMantenimientos.size === 0) return;
        const selectedIds = Array.from(this.selectedMantenimientos);
        const firstId = selectedIds[0];
        const firstItem = this.mantenimientos.find(m => m.id_mantenimiento === firstId);
        if (!firstItem) return;

        this.currentRecord = { ...firstItem };
        this.finishDesc = firstItem.desc_final || '';

        this.selectedBoletaEquipos.clear();
        selectedIds.forEach(id => this.selectedBoletaEquipos.add(id));

        this.boletaSiblingEquipos = this.mantenimientos.filter(
            m => selectedIds.includes(m.id_mantenimiento!) && m.id_mantenimiento !== firstId && m.estado !== 'DEVUELTO'
        );

        this.showFinishModal = true;
    }

    onBulkPresupuesto(): void {
        if (this.selectedMantenimientos.size === 0) return;
        if (this.selectedMantenimientos.size > 1) {
            alert('El presupuesto/cotización se debe armar para un equipo individual.');
            return;
        }
        const selectedId = Array.from(this.selectedMantenimientos)[0];
        const item = this.mantenimientos.find(m => m.id_mantenimiento === selectedId);
        if (item) {
            this.onPresupuesto(item);
        }
    }

    countByFilter(type: 'activos' | 'inactivos'): number {
        if (type === 'activos') {
            return this.mantenimientos.filter(m => m.estado !== 'DEVUELTO').length;
        } else {
            return this.mantenimientos.filter(m => m.estado === 'DEVUELTO').length;
        }
    }

    onEdit(item: Mantenimiento): void {
        this.currentRecord = { ...item };
        
        // Formatear fechas para que sean compatibles con <input type="date">
        if (this.currentRecord.fecha_entrada) {
            this.currentRecord.fecha_entrada = this.currentRecord.fecha_entrada.split('T')[0];
        }
        if (this.currentRecord.fecha_final && this.currentRecord.fecha_final !== '1000-01-01') {
            this.currentRecord.fecha_final = this.currentRecord.fecha_final.split('T')[0];
        }

        // Buscar otros equipos de la misma boleta en la sala
        this.selectedBoletaEquipos.clear();
        if (item.id_mantenimiento) {
            this.selectedBoletaEquipos.add(item.id_mantenimiento);
        }
        if (item.id_boleta) {
            this.boletaSiblingEquipos = this.mantenimientos.filter(
                m => m.id_boleta === item.id_boleta && m.id_mantenimiento !== item.id_mantenimiento
            );
        } else {
            this.boletaSiblingEquipos = [];
        }

        this.showModal = true;
    }

    toggleSiblingSelection(id: number): void {
        if (this.selectedBoletaEquipos.has(id)) {
            this.selectedBoletaEquipos.delete(id);
        } else {
            this.selectedBoletaEquipos.add(id);
        }
    }

    saveRecord(): void {
        if (!this.currentRecord.id_mantenimiento) return;

        const recordIdsToUpdate: number[] = Array.from(this.selectedBoletaEquipos);
        if (recordIdsToUpdate.length === 0) {
            alert('Por favor, selecciona al menos un equipo al que aplicar el informe.');
            return;
        }

        this.loading = true;
        const mainRecord = { ...this.currentRecord };

        const updateRequests = recordIdsToUpdate.map(id => {
            const originalRecord = this.mantenimientos.find(m => m.id_mantenimiento === id);
            const dataToUpdate = originalRecord ? {
                ...originalRecord,
                desc_final: mainRecord.desc_final,
                tecnico: mainRecord.tecnico,
                estado: mainRecord.estado,
                presupuesto: mainRecord.presupuesto
            } : mainRecord;
            return this.mantenimientoService.update(id, dataToUpdate);
        });

        forkJoin(updateRequests).subscribe({
            next: () => {
                this.loadData();
                this.closeModal();
                this.loading = false;
                alert('Registro(s) actualizado(s) con éxito.');
            },
            error: (err) => {
                console.error('Error al actualizar registros:', err);
                this.loading = false;
                alert('Ocurrió un error al actualizar el o los registros.');
            }
        });
    }

    saveRecordAndGeneratePDF(): void {
        if (!this.currentRecord.id_mantenimiento) return;

        const recordIdsToUpdate: number[] = Array.from(this.selectedBoletaEquipos);
        if (recordIdsToUpdate.length === 0) {
            alert('Por favor, selecciona al menos un equipo al que aplicar el informe.');
            return;
        }

        this.loading = true;
        const mainRecord = { ...this.currentRecord };

        const updateRequests = recordIdsToUpdate.map(id => {
            const originalRecord = this.mantenimientos.find(m => m.id_mantenimiento === id);
            const dataToUpdate = originalRecord ? {
                ...originalRecord,
                desc_final: mainRecord.desc_final,
                tecnico: mainRecord.tecnico,
                estado: mainRecord.estado,
                presupuesto: mainRecord.presupuesto
            } : mainRecord;
            return this.mantenimientoService.update(id, dataToUpdate);
        });

        forkJoin(updateRequests).subscribe({
            next: () => {
                // Ahora obtenemos los repuestos/presupuesto asociado a CADA equipo seleccionado
                const repuestosRequests = recordIdsToUpdate.map(id => 
                    this.mantenimientoService.getRepuestosByMantenimiento(id)
                );

                forkJoin(repuestosRequests).subscribe({
                    next: (repuestosList: any[][]) => {
                        const combinedRepuestos: any[] = [];
                        repuestosList.forEach(list => {
                            if (list && list.length > 0) {
                                combinedRepuestos.push(...list);
                            }
                        });

                        const selectedRecords = recordIdsToUpdate.map(id => {
                            const found = this.mantenimientos.find(m => m.id_mantenimiento === id);
                            if (found && id === mainRecord.id_mantenimiento) {
                                return mainRecord;
                            }
                            return found ? {
                                ...found,
                                desc_final: mainRecord.desc_final,
                                tecnico: mainRecord.tecnico,
                                estado: mainRecord.estado,
                                presupuesto: mainRecord.presupuesto
                            } : mainRecord;
                        });

                        this.pdfService.generateInformeTecnicoPDF(
                            selectedRecords, 
                            combinedRepuestos, 
                            mainRecord.tecnico || this.profile.username
                        );
                        this.loadData();
                        this.closeModal();
                        this.loading = false;
                        alert('Informe(s) actualizado(s) y PDF unificado generado con éxito.');
                    },
                    error: (err) => {
                        console.error('Error al obtener repuestos:', err);
                        const selectedRecords = recordIdsToUpdate.map(id => {
                            return id === mainRecord.id_mantenimiento ? mainRecord : (this.mantenimientos.find(m => m.id_mantenimiento === id) || mainRecord);
                        });
                        this.pdfService.generateInformeTecnicoPDF(
                            selectedRecords, 
                            [], 
                            mainRecord.tecnico || this.profile.username
                        );
                        this.loadData();
                        this.closeModal();
                        this.loading = false;
                        alert('Informe(s) actualizado(s) y PDF unificado generado (sin repuestos).');
                    }
                });
            },
            error: (err) => {
                console.error('Error al actualizar:', err);
                this.loading = false;
                alert('Ocurrió un error al actualizar el o los registros.');
            }
        });
    }

    // --- LOGICA DE FINALIZACIÓN ---

    onFinish(item: Mantenimiento): void {
        this.currentRecord = { ...item };
        this.finishDesc = item.desc_final || '';
        
        // Buscar otros equipos activos de la misma boleta en la sala para finalizarlos juntos
        this.selectedBoletaEquipos.clear();
        if (item.id_mantenimiento) {
            this.selectedBoletaEquipos.add(item.id_mantenimiento);
        }
        if (item.id_boleta) {
            this.boletaSiblingEquipos = this.mantenimientos.filter(
                m => m.id_boleta === item.id_boleta && m.id_mantenimiento !== item.id_mantenimiento && m.estado !== 'DEVUELTO'
            );
        } else {
            this.boletaSiblingEquipos = [];
        }
        
        this.showFinishModal = true;
    }

    closeFinishModal(): void {
        this.showFinishModal = false;
        this.finishDesc = '';
        this.currentRecord = this.getEmptyRecord();
        this.boletaSiblingEquipos = [];
        this.selectedBoletaEquipos.clear();
    }

    confirmFinish(): void {
        if (!this.currentRecord.id_mantenimiento) return;
        if (!this.finishDesc) {
            alert('Por favor, ingresa una descripción del trabajo realizado.');
            return;
        }

        const recordIdsToUpdate: number[] = Array.from(this.selectedBoletaEquipos);
        if (recordIdsToUpdate.length === 0) {
            alert('Por favor, selecciona al menos un equipo para finalizar.');
            return;
        }

        this.loading = true;
        const now = new Date().toISOString().split('T')[0];

        const updateRequests = recordIdsToUpdate.map(id => {
            const originalRecord = this.mantenimientos.find(m => m.id_mantenimiento === id);
            const dataToUpdate = originalRecord ? {
                ...originalRecord,
                desc_final: this.finishDesc,
                fecha_final: now,
                ubicacion: 'Rec. y Entrega',
                estado: 'Reparado'
            } : {
                desc_final: this.finishDesc,
                fecha_final: now,
                ubicacion: 'Rec. y Entrega',
                estado: 'Reparado'
            };
            return this.mantenimientoService.update(id, dataToUpdate);
        });

        forkJoin(updateRequests).subscribe({
            next: () => {
                this.loadData();
                this.closeFinishModal();
                this.loading = false;
                alert('Equipo(s) finalizado(s) y enviado(s) a Rec. y Entrega con éxito.');
            },
            error: (err) => {
                console.error('Error al finalizar equipo(s):', err);
                this.loading = false;
                alert('Error al procesar la finalización del o los equipos.');
            }
        });
    }

    closeModal(): void {
        this.showModal = false;
        this.currentRecord = this.getEmptyRecord();
    }

    // --- LOGICA DE PRESUPUESTO ---

    onPresupuesto(item: Mantenimiento): void {
        this.budgetBoletaId = item.id_boleta || 'Sin Boleta';
        this.budgetTecnicoGlobal = item.tecnico || this.profile.username || '';
        this.searchRepuestoText = '';
        this.loadRepuestos();

        // Obtener todos los equipos de la misma boleta en la sala
        let siblingEquipos: Mantenimiento[] = [];
        if (item.id_boleta) {
            siblingEquipos = this.allMantenimientos.filter(m => m.id_boleta === item.id_boleta);
        } else {
            siblingEquipos = [item];
        }

        // Mapear cada equipo para el estado local de edición
        this.budgetEquipos = siblingEquipos.map(eq => {
            const eqStruct: any = {
                mantenimiento: { ...eq },
                isSelected: eq.id_mantenimiento === item.id_mantenimiento, // Se selecciona por defecto el que se clickeó
                budgetItems: [] as any[],
                searchRepuestoText: '',
                showManualForm: false,
                manualRepuesto: { nombre: '', descripcion: '', costo: 0, stock: 1, moneda: '$U' }
            };

            if (eq.id_mantenimiento) {
                this.mantenimientoService.getRepuestosByMantenimiento(eq.id_mantenimiento).subscribe({
                    next: (items) => {
                        eqStruct.budgetItems = items.map(i => ({
                            ...i,
                            costo_unitario: i.costo_unitario,
                            moneda: i.moneda && ['$U', 'U$S'].includes(i.moneda) ? i.moneda : '$U'
                        }));
                    },
                    error: (err) => console.error(`Error al cargar repuestos para equipo ${eq.id_mantenimiento}:`, err)
                });
            }

            return eqStruct;
        });

        this.isBudgetScreenOpen = true;
    }

    closeBudgetScreen(): void {
        this.isBudgetScreenOpen = false;
        this.budgetEquipos = [];
        this.budgetBoletaId = '';
    }

    // Mantener para compatibilidad si hay referencias residuales
    closeBudgetModal(): void {
        this.closeBudgetScreen();
    }

    getFilteredAvailableRepuestosForEq(searchQuery: string): Repuesto[] {
        if (!searchQuery) return [];
        const search = searchQuery.toLowerCase();
        return this.availableRepuestos.filter(r => 
            r.nombre.toLowerCase().includes(search) || 
            r.descripcion?.toLowerCase().includes(search)
        ).slice(0, 5); // Limitar a 5 sugerencias
    }

    addRepuestoToEquipment(eq: any, repuesto: Repuesto): void {
        const existing = eq.budgetItems.find((i: any) => i.id_repuesto === repuesto.idrepuestos);

        if (existing) {
            existing.cantidad++;
        } else {
            eq.budgetItems.push({
                id_repuesto: repuesto.idrepuestos,
                nombre: repuesto.nombre,
                descripcion: repuesto.descripcion,
                cantidad: 1,
                costo_unitario: repuesto.costo,
                moneda: repuesto.moneda && ['$U', 'U$S'].includes(repuesto.moneda) ? repuesto.moneda : '$U',
                stock: repuesto.stock
            });
        }
        eq.searchRepuestoText = '';
    }

    removeRepuestoFromEquipment(eq: any, index: number): void {
        eq.budgetItems.splice(index, 1);
    }

    validateEquipmentBudgetQty(eq: any, item: any): void {
        if (item.cantidad < 1) {
            item.cantidad = 1;
        }
    }

    toggleEquipmentManualForm(eq: any): void {
        eq.showManualForm = !eq.showManualForm;
        eq.manualRepuesto = { nombre: '', descripcion: '', costo: 0, stock: 1, moneda: '$U' };
    }

    saveEquipmentManualRepuesto(eq: any): void {
        if (!eq.manualRepuesto.nombre || eq.manualRepuesto.costo <= 0 || (eq.manualRepuesto.stock ?? 0) <= 0) {
            alert('Por favor, completa el nombre, un costo y stock válidos para el repuesto.');
            return;
        }

        this.loading = true;
        this.repuestosService.create(eq.manualRepuesto).subscribe({
            next: (newRepuesto) => {
                const repuestoToAdd: Repuesto = {
                    ...eq.manualRepuesto,
                    idrepuestos: newRepuesto.idrepuestos || newRepuesto.id || newRepuesto.insertId
                };
                
                this.addRepuestoToEquipment(eq, repuestoToAdd);
                this.toggleEquipmentManualForm(eq);
                this.loading = false;
                alert('Repuesto creado y añadido al presupuesto del equipo.');
            },
            error: (err) => {
                console.error('Error al crear repuesto manual:', err);
                this.loading = false;
                alert('Error al guardar el nuevo repuesto en el catálogo.');
            }
        });
    }

    getEquipmentTotals(eq: any): { UYU: number; USD: number } {
        let uyu = 0;
        let usd = 0;
        if (eq && eq.budgetItems) {
            for (const item of eq.budgetItems) {
                const itemTotal = (item.cantidad || 1) * (item.costo_unitario || 0);
                if (item.moneda === 'U$S') {
                    usd += itemTotal;
                } else {
                    uyu += itemTotal;
                }
            }
        }
        return { UYU: uyu, USD: usd };
    }

    getEquipmentTotalFormatted(eq: any): string {
        const totals = this.getEquipmentTotals(eq);
        const parts: string[] = [];
        if (totals.UYU > 0 || totals.USD === 0) {
            parts.push(`$U ${totals.UYU.toLocaleString()}`);
        }
        if (totals.USD > 0) {
            parts.push(`U$S ${totals.USD.toLocaleString()}`);
        }
        return parts.join(' + ');
    }

    getEquipmentTotal(eq: any): number {
        return eq.budgetItems.reduce((acc: number, item: any) => acc + (item.cantidad * item.costo_unitario), 0);
    }

    getOverallTotalFormatted(): string {
        let uyu = 0;
        let usd = 0;
        this.budgetEquipos
            .filter(eq => eq.isSelected)
            .forEach(eq => {
                const totals = this.getEquipmentTotals(eq);
                uyu += totals.UYU;
                usd += totals.USD;
            });
        const parts: string[] = [];
        if (uyu > 0 || usd === 0) {
            parts.push(`$U ${uyu.toLocaleString()}`);
        }
        if (usd > 0) {
            parts.push(`U$S ${usd.toLocaleString()}`);
        }
        return parts.join(' + ');
    }

    getOverallTotal(): string {
        return this.getOverallTotalFormatted();
    }

    confirmAllBudgets(): void {
        const selectedEquipos = this.budgetEquipos.filter(eq => eq.isSelected);
        if (selectedEquipos.length === 0) {
            alert('Por favor, selecciona al menos un equipo para presupuestar.');
            return;
        }

        if (!this.budgetTecnicoGlobal) {
            alert('Por favor, ingresa el nombre del técnico.');
            return;
        }

        this.loading = true;

        const operations: any[] = [];
        selectedEquipos.forEach(eq => {
            const formattedTotal = this.getEquipmentTotalFormatted(eq);
            const dataToUpdate = {
                ...eq.mantenimiento,
                tecnico: this.budgetTecnicoGlobal,
                presupuesto: formattedTotal
            };

            // Añadir las operaciones de forma estrictamente secuencial al array
            operations.push(this.mantenimientoService.update(eq.mantenimiento.id_mantenimiento, dataToUpdate));
            operations.push(this.mantenimientoService.saveRepuestosMantenimiento(
                eq.mantenimiento.id_mantenimiento,
                eq.budgetItems,
                this.budgetTecnicoGlobal,
                this.getEquipmentTotal(eq)
            ));
        });

        // Ejecutar todas las llamadas de base de datos secuencialmente para evitar deadlocks de stock
        concat(...operations).subscribe({
            next: () => {
                // Se emite un evento por cada operación finalizada
            },
            error: (err) => {
                console.error('Error al guardar presupuestos:', err);
                this.loading = false;
                alert('Error al guardar los presupuestos.');
            },
            complete: () => {
                // Generar un único PDF unificado con todos los equipos seleccionados de la boleta
                this.pdfService.generateBoletaPresupuestoPDF(selectedEquipos, this.budgetTecnicoGlobal);

                this.loadData();
                this.closeBudgetScreen();
                this.loading = false;
                alert('Presupuestos confirmados y PDF de boleta unificado generado.');
            }
        });
    }

    loadRepuestos(): void {
        this.repuestosService.getAll().subscribe({
            next: (data) => this.availableRepuestos = data,
            error: (err) => console.error('Error al cargar repuestos:', err)
        });
    }

    get filteredAvailableRepuestos(): Repuesto[] {
        if (!this.searchRepuestoText) return [];
        const search = this.searchRepuestoText.toLowerCase();
        return this.availableRepuestos.filter(r => 
            r.nombre.toLowerCase().includes(search) || 
            r.descripcion?.toLowerCase().includes(search)
        ).slice(0, 5); // Limitar sugerencias
    }

    addRepuestoToBudget(repuesto: Repuesto): void {
        const existing = this.budgetItems.find(i => i.id_repuesto === repuesto.idrepuestos);
        const currentQty = existing ? existing.cantidad : 0;
        const availableStock = repuesto.stock !== undefined ? repuesto.stock : 0;

        if (currentQty + 1 > availableStock) {
            alert(`Stock insuficiente para ${repuesto.nombre}. Disponible: ${availableStock}`);
            return;
        }

        if (existing) {
            existing.cantidad++;
        } else {
            this.budgetItems.push({
                id_repuesto: repuesto.idrepuestos,
                nombre: repuesto.nombre,
                descripcion: repuesto.descripcion,
                cantidad: 1,
                costo_unitario: repuesto.costo,
                moneda: repuesto.moneda && ['$U', 'U$S'].includes(repuesto.moneda) ? repuesto.moneda : '$U',
                stock: repuesto.stock
            });
        }
        this.searchRepuestoText = '';
    }

    removeRepuestoFromBudget(index: number): void {
        this.budgetItems.splice(index, 1);
    }

    validateBudgetQty(item: any): void {
        const availableStock = item.stock !== undefined ? item.stock : 0;
        if (item.cantidad > availableStock) {
            alert(`Stock insuficiente para ${item.nombre}. Máximo disponible: ${availableStock}`);
            item.cantidad = availableStock;
        } else if (item.cantidad < 1) {
            item.cantidad = 1;
        }
    }

    toggleManualForm(): void {
        this.showManualForm = !this.showManualForm;
        this.manualRepuesto = { nombre: '', descripcion: '', costo: 0, stock: 1, moneda: '$U' };
    }

    saveManualRepuestoToBudget(): void {
        if (!this.manualRepuesto.nombre || this.manualRepuesto.costo <= 0 || (this.manualRepuesto.stock ?? 0) <= 0) {
            alert('Por favor, completa el nombre, un costo y stock válidos para el repuesto.');
            return;
        }

        this.loading = true;
        // 1. Guardar en el catálogo general primero
        this.repuestosService.create(this.manualRepuesto).subscribe({
            next: (newRepuesto) => {
                // 2. Añadir al presupuesto actual
                // Dependiendo del backend, newRepuesto puede ser el objeto o tener el insertId
                const repuestoToAdd: Repuesto = {
                    ...this.manualRepuesto,
                    idrepuestos: newRepuesto.idrepuestos || newRepuesto.id || newRepuesto.insertId
                };
                
                this.addRepuestoToBudget(repuestoToAdd);
                this.toggleManualForm();
                this.loading = false;
                alert('Repuesto creado y añadido al presupuesto.');
            },
            error: (err) => {
                console.error('Error al crear repuesto manual:', err);
                this.loading = false;
                alert('Error al guardar el nuevo repuesto en el catálogo.');
            }
        });
    }

    get budgetTotal(): number {
        return this.budgetItems.reduce((acc, item) => acc + (item.cantidad * item.costo_unitario), 0);
    }

    confirmBudget(): void {
        if (!this.currentRecord.id_mantenimiento) return;
        if (!this.budgetTecnico) {
            alert('Por favor, ingresa el nombre del técnico.');
            return;
        }

        this.loading = true;
        
        this.mantenimientoService.saveRepuestosMantenimiento(
            this.currentRecord.id_mantenimiento, 
            this.budgetItems, 
            this.budgetTecnico, 
            this.budgetTotal
        ).subscribe({
            next: () => {
                this.pdfService.generatePresupuestoPDF(this.currentRecord, this.budgetItems, this.budgetTecnico);
                this.loadData();
                this.closeBudgetModal();
                this.loading = false;
                alert('Presupuesto confirmado y PDF generado.');
            },
            error: (err) => {
                console.error('Error al guardar presupuesto:', err);
                this.loading = false;
                alert('Error al guardar el presupuesto.');
            }
        });
    }

    onProfileClick(): void {
        this.router.navigate(['/dashboard/profile']);
    }

    goToSelector(): void {
        this.router.navigate(['/selector']);
    }

    goToRepuestos(): void {
        this.router.navigate(['/repuestos']);
    }

    generateRoomReport(): void {
        const activeRecords = this.mantenimientos.filter(m => m.estado !== 'DEVUELTO');
        if (activeRecords.length === 0) {
            alert('No hay equipos activos en la sala para generar un reporte.');
            return;
        }

        const groupsMap: { [key: string]: Mantenimiento[] } = {};
        activeRecords.forEach(m => {
            const unit = (m.procedencia || 'Sin Procedencia').trim();
            if (!groupsMap[unit]) {
                groupsMap[unit] = [];
            }
            groupsMap[unit].push(m);
        });

        const groupedData = Object.keys(groupsMap).map(key => ({
            procedencia: key,
            equipos: groupsMap[key]
        }));

        this.pdfService.generateRoomEquipmentsByUnitPDF(this.salaName, groupedData);
    }

    logout(): void {
        this.auth.logout();
        this.router.navigate(['/login']);
    }
}
