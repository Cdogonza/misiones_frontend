import { Component, ElementRef, HostListener, OnInit, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { forkJoin, Observable } from 'rxjs';
import { AuthService } from '../../core/services/auth.service';
import { DataService } from '../../core/services/data.service';
import { InspeccionesService } from '../../core/services/inspecciones.service';
import { PdfService } from '../../core/services/pdf.service';
import { DashboardStateService } from '../../core/services/dashboard-state.service';
import { Unidad } from '../../core/models/data.model';
import { ActaFormData, ActaMaterialItem, Inspeccion, TipoActa } from '../../core/models/inspeccion.model';
import { UserProfile } from '../../core/models/user.model';

export interface InspeccionGroup {
    groupKey: string;
    equipo: string;
    id_unidad: number;
    unidadLabel: string;
    items: Inspeccion[];
}

@Component({
    selector: 'app-dashboard',
    standalone: true,
    imports: [CommonModule, FormsModule],
    templateUrl: './dashboard.component.html',
    styleUrl: './dashboard.component.scss'
})
export class DashboardComponent implements OnInit {
    profile: UserProfile = { idusuario: 0, username: '', email: '' };
    loading = false;
    loadingUnidades = false;
    saving = false;
    errorMessage = '';

    // Control de buscador de unidades
    @ViewChild('unitSearchBox') unitSearchBox?: ElementRef<HTMLElement>;
    showUnitDropdown = false;

    // Paginación de tabla
    currentPage = 1;
    pageSize = 25;

    // Modal Agregar / Editar Inspección
    showModal = false;
    isEditing = false;
    formModel: Inspeccion = {
        id_unidad: 0,
        equipo: '',
        componente: '',
        nro_serie: '',
        cantidad: 1
    };

    // Modal Confección de Acta (Alta / Baja)
    showActaModal = false;
    actaStep: 1 | 2 = 1;
    loadingActaItems = false;
    savingActa = false;
    actaUnidadId: number = 0;
    actaUnidadFilterText = '';
    actaUnitItems: Inspeccion[] = [];
    actaBajaSearch = '';
    actaSelectedBajaMap: { [id: number]: { selected: boolean; cantidad: number } } = {};
    actaAltaItems: ActaMaterialItem[] = [];
    actaNewAltaItem: ActaMaterialItem = {
        equipo: '',
        componente: '',
        nro_serie: '',
        cantidad: 1
    };
    actaForm: ActaFormData = {
        tipo: 'BAJA',
        nroActa: '',
        fechaTexto: '',
        cargoBatallon: '',
        interviniente1: '',
        interviniente2: '',
        interviniente3: '',
        interviniente4: '',
        interviniente5: '',
        destinoCopia: '',
        ofComDe: ''
    };

    constructor(
        public auth: AuthService,
        private dataService: DataService,
        private inspeccionesService: InspeccionesService,
        private pdfService: PdfService,
        private router: Router,
        private stateService: DashboardStateService
    ) { }

    // ── Proxies al estado persistente ──────────────────────────────────────

    get searchText(): string { return this.stateService.getState().searchText; }
    set searchText(v: string) { this.stateService.patch({ searchText: v }); }

    get selectedUnidad(): Unidad | null { return this.stateService.getState().selectedUnidad; }
    set selectedUnidad(v: Unidad | null) { this.stateService.patch({ selectedUnidad: v }); }

    get serieSearchText(): string { return this.stateService.getState().serieSearchText; }
    set serieSearchText(v: string) { this.stateService.patch({ serieSearchText: v }); }

    get activeSerieFilter(): string { return this.stateService.getState().activeSerieFilter; }
    set activeSerieFilter(v: string) { this.stateService.patch({ activeSerieFilter: v }); }

    get unidades(): Unidad[] { return this.stateService.getState().unidades; }
    set unidades(v: Unidad[]) { this.stateService.patch({ unidades: v }); }

    get inspecciones(): Inspeccion[] { return this.stateService.getState().inspecciones; }
    set inspecciones(v: Inspeccion[]) { this.stateService.patch({ inspecciones: v }); }

    get tableSearchText(): string { return this.stateService.getState().tableSearchText; }
    set tableSearchText(v: string) {
        this.stateService.patch({ tableSearchText: v });
        this.currentPage = 1;
    }

    get hasActiveFilter(): boolean {
        return !!this.selectedUnidad || !!this.activeSerieFilter;
    }

    // ── Permisos ───────────────────────────────────────────────────────────

    get canEdit(): boolean {
        return this.auth.canEditInspecciones(this.profile.oficina || this.auth.getUserOficina());
    }

    // ── Ciclo de vida ──────────────────────────────────────────────────────

    ngOnInit(): void {
        const oficina = this.auth.getUserOficina();
        const esDeposito = oficina?.toLowerCase().includes('deposito');
        const esJefatura = this.auth.isJefatura();
        if (esDeposito && !esJefatura) {
            this.router.navigate(['/deposito']);
            return;
        }

        this.loadProfile();

        if (this.unidades.length === 0) {
            this.loadUnidades();
        }

        // Solo cargar inspecciones si ya había algún filtro activo
        if (this.hasActiveFilter) {
            this.loadInspecciones();
        }
    }

    loadProfile(): void {
        this.auth.getProfile().subscribe({
            next: (data) => { this.profile = data; },
            error: () => { console.error('Error al cargar perfil.'); }
        });
    }

    loadUnidades(): void {
        this.loadingUnidades = true;
        this.dataService.getUnidades().subscribe({
            next: (data) => {
                this.unidades = data;
                this.loadingUnidades = false;
            },
            error: () => {
                this.loadingUnidades = false;
                alert('Error al cargar el listado de unidades.');
            }
        });
    }

    // ── Filtro obligatorio por Unidad ──────────────────────────────────────

    get filteredUnidades(): Unidad[] {
        const search = (this.searchText || '').trim().toLowerCase();
        if (!search) return this.unidades;
        return this.unidades.filter(u =>
            (u.unidad?.toLowerCase().includes(search) || false) ||
            (u.nombre_de_la_unidad?.toLowerCase().includes(search) || false)
        );
    }

    onUnitSearchFocus(): void {
        this.showUnitDropdown = true;
    }

    onUnitSearchInput(): void {
        this.showUnitDropdown = true;
        if (this.selectedUnidad && this.searchText !== this.formatUnidadLabel(this.selectedUnidad)) {
            this.stateService.patch({
                selectedUnidad: null,
                tableSearchText: ''
            });
            this.currentPage = 1;
            if (this.activeSerieFilter) {
                this.loadInspecciones();
            } else {
                this.inspecciones = [];
            }
        }
    }

    @HostListener('document:mousedown', ['$event'])
    onDocumentMouseDown(event: MouseEvent): void {
        if (!this.showUnitDropdown) return;
        const container = this.unitSearchBox?.nativeElement;
        if (container && !container.contains(event.target as Node)) {
            this.showUnitDropdown = false;
        }
    }

    formatUnidadLabel(u: Unidad): string {
        return u.unidad ? `${u.unidad} - ${u.nombre_de_la_unidad}` : u.nombre_de_la_unidad;
    }

    getUnidadLabelForItem(item: Inspeccion): string {
        if (item.unidad && item.nombre_de_la_unidad) {
            return `${item.unidad} - ${item.nombre_de_la_unidad}`;
        }
        if (item.nombre_de_la_unidad) return item.nombre_de_la_unidad;
        if (item.unidad) return item.unidad;
        const found = this.unidades.find(u => Number(u.codigo_unidad) === Number(item.id_unidad));
        return found ? this.formatUnidadLabel(found) : `Unidad #${item.id_unidad}`;
    }

    selectUnidad(unidad: Unidad): void {
        this.showUnitDropdown = false;
        this.currentPage = 1;
        this.stateService.patch({
            selectedUnidad: unidad,
            searchText: this.formatUnidadLabel(unidad),
            tableSearchText: ''
        });
        this.loadInspecciones();
    }

    selectUnidadById(idUnidad: number): void {
        const found = this.unidades.find(u => Number(u.codigo_unidad) === Number(idUnidad));
        if (found) {
            this.stateService.patch({
                serieSearchText: '',
                activeSerieFilter: ''
            });
            this.selectUnidad(found);
        }
    }

    onSearchBySerie(): void {
        const trimmed = (this.serieSearchText || '').trim();
        if (!trimmed) {
            this.clearSerieFilter();
            return;
        }

        if (!this.selectedUnidad && trimmed.length < 2) {
            alert('Ingresá al menos 2 caracteres para buscar por número de serie.');
            return;
        }

        this.currentPage = 1;
        this.stateService.patch({
            activeSerieFilter: trimmed,
            tableSearchText: ''
        });
        this.loadInspecciones();
    }

    clearSerieFilter(): void {
        this.currentPage = 1;
        this.errorMessage = '';
        this.stateService.patch({
            serieSearchText: '',
            activeSerieFilter: '',
            tableSearchText: ''
        });
        if (this.selectedUnidad) {
            this.loadInspecciones();
        } else {
            this.inspecciones = [];
        }
    }

    clearUnidad(): void {
        this.showUnitDropdown = false;
        this.currentPage = 1;
        this.errorMessage = '';
        this.stateService.patch({
            searchText: '',
            selectedUnidad: null,
            serieSearchText: '',
            activeSerieFilter: '',
            inspecciones: [],
            tableSearchText: ''
        });
    }

    loadInspecciones(): void {
        if (!this.hasActiveFilter) {
            this.inspecciones = [];
            return;
        }

        this.loading = true;
        this.errorMessage = '';
        this.inspeccionesService.search({
            id_unidad: this.selectedUnidad?.codigo_unidad,
            nro_serie: this.activeSerieFilter || undefined
        }).subscribe({
            next: (data) => {
                this.inspecciones = Array.isArray(data) ? data : [];
                this.currentPage = 1;
                this.loading = false;
            },
            error: (err) => {
                this.loading = false;
                this.inspecciones = [];
                this.errorMessage = err?.error?.message || 'No se pudieron cargar las inspecciones con los filtros seleccionados.';
            }
        });
    }

    // ── Filtrado interno y paginación ──────────────────────────────────────

    get filteredInspecciones(): Inspeccion[] {
        const search = (this.tableSearchText || '').trim().toLowerCase();
        if (!search) return this.inspecciones;

        return this.inspecciones.filter(item =>
            (item.equipo?.toLowerCase().includes(search) || false) ||
            (item.componente?.toLowerCase().includes(search) || false) ||
            (item.nro_serie?.toLowerCase().includes(search) || false) ||
            (this.getUnidadLabelForItem(item).toLowerCase().includes(search))
        );
    }

    get groupedInspecciones(): InspeccionGroup[] {
        const groupsMap = new Map<string, InspeccionGroup>();
        const separateByUnit = !this.selectedUnidad;

        for (const item of this.filteredInspecciones) {
            const displayEquipo = (item.equipo || 'Sin Equipo').trim();
            const key = separateByUnit
                ? `${item.id_unidad}::${displayEquipo.toLowerCase()}`
                : displayEquipo.toLowerCase();

            if (!groupsMap.has(key)) {
                groupsMap.set(key, {
                    groupKey: key,
                    equipo: displayEquipo,
                    id_unidad: Number(item.id_unidad),
                    unidadLabel: this.getUnidadLabelForItem(item),
                    items: []
                });
            }
            groupsMap.get(key)!.items.push(item);
        }

        const groups = Array.from(groupsMap.values());
        groups.sort((a, b) => {
            if (separateByUnit) {
                const uCmp = a.unidadLabel.localeCompare(b.unidadLabel);
                if (uCmp !== 0) return uCmp;
            }
            return a.equipo.localeCompare(b.equipo);
        });
        groups.forEach(g =>
            g.items.sort((a, b) => (a.componente || '').localeCompare(b.componente || ''))
        );

        return groups;
    }

    get totalPages(): number {
        if (this.pageSize <= 0) return 1;
        return Math.max(1, Math.ceil(this.groupedInspecciones.length / this.pageSize));
    }

    get paginatedGroups(): InspeccionGroup[] {
        if (this.pageSize <= 0) return this.groupedInspecciones;
        const start = (this.currentPage - 1) * this.pageSize;
        return this.groupedInspecciones.slice(start, start + this.pageSize);
    }

    get existingEquiposInUnidad(): string[] {
        const set = new Set<string>();
        this.inspecciones.forEach(i => {
            if (i.equipo && i.equipo.trim()) {
                set.add(i.equipo.trim());
            }
        });
        return Array.from(set).sort((a, b) => a.localeCompare(b));
    }

    onPageSizeChange(): void {
        this.currentPage = 1;
    }

    prevPage(): void {
        if (this.currentPage > 1) this.currentPage--;
    }

    nextPage(): void {
        if (this.currentPage < this.totalPages) this.currentPage++;
    }

    // ── CRUD de Inspecciones ───────────────────────────────────────────────

    private createEmptyForm(): Inspeccion {
        return {
            id_unidad: this.selectedUnidad?.codigo_unidad || 0,
            equipo: '',
            componente: '',
            nro_serie: '',
            cantidad: 1
        };
    }

    openCreateModal(): void {
        if (!this.canEdit || !this.selectedUnidad) return;
        this.isEditing = false;
        this.formModel = this.createEmptyForm();
        this.showModal = true;
    }

    openEditModal(item: Inspeccion): void {
        if (!this.canEdit) return;
        this.isEditing = true;
        this.formModel = {
            id: item.id,
            id_unidad: Number(item.id_unidad),
            equipo: item.equipo || '',
            componente: item.componente || '',
            nro_serie: item.nro_serie || '',
            cantidad: Number(item.cantidad) || 1
        };
        this.showModal = true;
    }

    closeModal(): void {
        if (this.saving) return;
        this.showModal = false;
    }

    saveInspeccion(): void {
        if (!this.canEdit) {
            alert('No tenés permisos para modificar registros de inspecciones.');
            return;
        }

        if (!this.formModel.id_unidad || Number(this.formModel.id_unidad) <= 0) {
            alert('Debés seleccionar una unidad válida.');
            return;
        }
        if (!this.formModel.equipo || !this.formModel.equipo.trim()) {
            alert('El campo Equipo es obligatorio.');
            return;
        }
        if (!this.formModel.componente || !this.formModel.componente.trim()) {
            alert('El campo Componente es obligatorio.');
            return;
        }
        if (!this.formModel.cantidad || Number(this.formModel.cantidad) < 1) {
            alert('La cantidad debe ser al menos 1.');
            return;
        }

        this.saving = true;

        if (this.isEditing && this.formModel.id) {
            this.inspeccionesService.update(this.formModel.id, this.formModel).subscribe({
                next: () => {
                    this.saving = false;
                    this.showModal = false;
                    this.loadInspecciones();
                },
                error: (err) => {
                    this.saving = false;
                    alert('Error al modificar el registro: ' + (err?.error?.message || 'Error de servidor'));
                }
            });
        } else {
            this.inspeccionesService.create(this.formModel).subscribe({
                next: () => {
                    this.saving = false;
                    this.showModal = false;
                    this.loadInspecciones();
                },
                error: (err) => {
                    this.saving = false;
                    alert('Error al agregar el registro: ' + (err?.error?.message || 'Error de servidor'));
                }
            });
        }
    }

    onDelete(item: Inspeccion): void {
        if (!this.canEdit || !item.id) return;

        const serieInfo = item.nro_serie ? ` (Serie: ${item.nro_serie})` : '';
        if (!confirm(`¿Estás seguro de que deseas eliminar "${item.equipo} - ${item.componente}${serieInfo}"?`)) {
            return;
        }

        this.loading = true;
        this.inspeccionesService.delete(item.id).subscribe({
            next: () => {
                this.loadInspecciones();
            },
            error: (err) => {
                this.loading = false;
                alert('Error al eliminar el registro: ' + (err?.error?.message || 'Error de servidor'));
            }
        });
    }

    // ── Confección de Actas (Alta / Baja) ─────────────────────────────────

    private getDefaultFechaActa(): string {
        const meses = [
            'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
            'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'
        ];
        const now = new Date();
        const dia = String(now.getDate()).padStart(2, '0');
        const mes = meses[now.getMonth()];
        const anio = now.getFullYear();
        return `${dia} días del mes de ${mes} del año ${anio}`;
    }

    get actaUnidadObj(): Unidad | null {
        if (!this.actaUnidadId) return null;
        return this.unidades.find(u => Number(u.codigo_unidad) === Number(this.actaUnidadId)) || null;
    }

    get filteredActaUnidades(): Unidad[] {
        const search = (this.actaUnidadFilterText || '').trim().toLowerCase();
        if (!search) return this.unidades;
        return this.unidades.filter(u =>
            (u.unidad?.toLowerCase().includes(search) || false) ||
            (u.nombre_de_la_unidad?.toLowerCase().includes(search) || false)
        );
    }

    get filteredActaBajaItems(): Inspeccion[] {
        const search = (this.actaBajaSearch || '').trim().toLowerCase();
        const sorted = [...this.actaUnitItems].sort((a, b) => {
            const eqCmp = (a.equipo || '').localeCompare(b.equipo || '');
            if (eqCmp !== 0) return eqCmp;
            return (a.componente || '').localeCompare(b.componente || '');
        });
        if (!search) return sorted;
        return sorted.filter(item =>
            (item.equipo?.toLowerCase().includes(search) || false) ||
            (item.componente?.toLowerCase().includes(search) || false) ||
            (item.nro_serie?.toLowerCase().includes(search) || false)
        );
    }

    get actaExistingEquipos(): string[] {
        const set = new Set<string>();
        this.actaUnitItems.forEach(i => {
            if (i.equipo && i.equipo.trim()) set.add(i.equipo.trim());
        });
        this.actaAltaItems.forEach(i => {
            if (i.equipo && i.equipo.trim()) set.add(i.equipo.trim());
        });
        return Array.from(set).sort((a, b) => a.localeCompare(b));
    }

    get actaSelectedItems(): ActaMaterialItem[] {
        if (this.actaForm.tipo === 'ALTA') {
            return this.actaAltaItems;
        }
        return this.actaUnitItems
            .filter(item => item.id != null && this.actaSelectedBajaMap[item.id]?.selected)
            .map(item => {
                const entry = this.actaSelectedBajaMap[item.id!];
                const maxQty = Number(item.cantidad) || 1;
                const qty = Math.min(maxQty, Math.max(1, Number(entry?.cantidad) || maxQty));
                return {
                    id: item.id,
                    equipo: item.equipo,
                    componente: item.componente,
                    nro_serie: item.nro_serie || null,
                    cantidad: qty,
                    cantidadOriginal: maxQty
                };
            });
    }

    openActaModal(tipoInicial: TipoActa = 'BAJA'): void {
        if (!this.canEdit) {
            alert('No tenés permisos para confeccionar actas de inspecciones.');
            return;
        }

        const initialUnit = this.selectedUnidad || null;
        this.actaStep = 1;
        this.actaUnidadId = initialUnit ? Number(initialUnit.codigo_unidad) : 0;
        this.actaUnidadFilterText = '';
        this.actaBajaSearch = '';
        this.actaSelectedBajaMap = {};
        this.actaAltaItems = [];
        this.actaNewAltaItem = { equipo: '', componente: '', nro_serie: '', cantidad: 1 };

        const unitName = initialUnit?.nombre_de_la_unidad || '';
        this.actaForm = {
            tipo: tipoInicial,
            nroActa: '',
            fechaTexto: this.getDefaultFechaActa(),
            cargoBatallon: '',
            interviniente1: '',
            interviniente2: '',
            interviniente3: '',
            interviniente4: '',
            interviniente5: '',
            destinoCopia: unitName ? `a ${unitName}` : '',
            ofComDe: unitName
        };

        this.showActaModal = true;

        if (this.actaUnidadId) {
            this.loadActaUnitItems();
        } else {
            this.actaUnitItems = [];
        }
    }

    closeActaModal(): void {
        if (this.savingActa) return;
        this.showActaModal = false;
    }

    setActaTipo(tipo: TipoActa): void {
        if (this.actaForm.tipo === tipo) return;
        this.actaForm.tipo = tipo;
    }

    onActaUnidadChange(): void {
        this.actaSelectedBajaMap = {};
        this.actaBajaSearch = '';
        const unitName = this.actaUnidadObj?.nombre_de_la_unidad || '';
        this.actaForm.destinoCopia = unitName ? `a ${unitName}` : '';
        this.actaForm.ofComDe = unitName;

        if (this.actaUnidadId) {
            this.loadActaUnitItems();
        } else {
            this.actaUnitItems = [];
        }
    }

    loadActaUnitItems(): void {
        if (!this.actaUnidadId) {
            this.actaUnitItems = [];
            return;
        }
        this.loadingActaItems = true;
        this.inspeccionesService.getByUnidad(this.actaUnidadId).subscribe({
            next: (data) => {
                this.actaUnitItems = Array.isArray(data) ? data : [];
                this.actaSelectedBajaMap = {};
                for (const item of this.actaUnitItems) {
                    if (item.id != null) {
                        this.actaSelectedBajaMap[item.id] = {
                            selected: false,
                            cantidad: Number(item.cantidad) || 1
                        };
                    }
                }
                this.loadingActaItems = false;
            },
            error: () => {
                this.actaUnitItems = [];
                this.loadingActaItems = false;
                alert('Error al cargar los componentes de la unidad seleccionada.');
            }
        });
    }

    toggleActaBajaItem(item: Inspeccion): void {
        if (item.id == null) return;
        const current = this.actaSelectedBajaMap[item.id] || {
            selected: false,
            cantidad: Number(item.cantidad) || 1
        };
        this.actaSelectedBajaMap[item.id] = {
            selected: !current.selected,
            cantidad: current.cantidad || Number(item.cantidad) || 1
        };
    }

    selectAllVisibleActaBaja(select: boolean): void {
        for (const item of this.filteredActaBajaItems) {
            if (item.id != null) {
                const current = this.actaSelectedBajaMap[item.id] || {
                    selected: false,
                    cantidad: Number(item.cantidad) || 1
                };
                this.actaSelectedBajaMap[item.id] = {
                    ...current,
                    selected: select
                };
            }
        }
    }

    addActaAltaItem(): void {
        const equipo = (this.actaNewAltaItem.equipo || '').trim();
        const componente = (this.actaNewAltaItem.componente || '').trim();
        const nro_serie = (this.actaNewAltaItem.nro_serie || '').trim();
        const cantidad = Number(this.actaNewAltaItem.cantidad) || 0;

        if (!equipo) {
            alert('Ingresá el nombre del Equipo.');
            return;
        }
        if (!componente) {
            alert('Ingresá el nombre del Componente (Material).');
            return;
        }
        if (cantidad < 1) {
            alert('La cantidad debe ser al menos 1.');
            return;
        }

        this.actaAltaItems.push({
            equipo,
            componente,
            nro_serie: nro_serie || null,
            cantidad
        });

        // Mantenemos el equipo precargado para agilizar múltiples componentes del mismo equipo
        this.actaNewAltaItem = {
            equipo,
            componente: '',
            nro_serie: '',
            cantidad: 1
        };
    }

    removeActaAltaItem(index: number): void {
        this.actaAltaItems.splice(index, 1);
    }

    goToActaFormStep(): void {
        if (!this.actaUnidadId) {
            alert('Debés seleccionar una unidad.');
            return;
        }
        if (this.actaSelectedItems.length === 0) {
            alert(
                this.actaForm.tipo === 'BAJA'
                    ? 'Seleccioná al menos un componente para dar de baja.'
                    : 'Agregá al menos un componente a la lista de alta.'
            );
            return;
        }
        this.actaStep = 2;
    }

    get actaPreviewIntervinientes(): string {
        const list = [
            this.actaForm.interviniente1,
            this.actaForm.interviniente2,
            this.actaForm.interviniente3,
            this.actaForm.interviniente4,
            this.actaForm.interviniente5
        ]
            .map(v => (v || '').trim())
            .filter(Boolean);
        return list.length > 0 ? `, ${list.join(', ')}` : '';
    }

    confirmAndGenerateActa(): void {
        if (!this.canEdit) {
            alert('No tenés permisos para confeccionar actas de inspecciones.');
            return;
        }
        if (!this.actaUnidadId) {
            alert('Debés seleccionar una unidad.');
            return;
        }

        const items = this.actaSelectedItems;
        if (items.length === 0) {
            alert('No hay materiales seleccionados para el acta.');
            return;
        }

        if (!this.actaForm.nroActa.trim()) {
            alert('Ingresá el Número de Acta.');
            return;
        }
        if (!this.actaForm.fechaTexto.trim()) {
            alert('Ingresá la fecha del Acta.');
            return;
        }
        if (!this.actaForm.cargoBatallon.trim()) {
            alert('Ingresá el cargo/representante del Batallón.');
            return;
        }
        if (!this.actaForm.interviniente1.trim()) {
            alert('Ingresá al menos un interviniente.');
            return;
        }
        if (!this.actaForm.destinoCopia.trim()) {
            alert('Ingresá el destino de la copia.');
            return;
        }
        if (!this.actaForm.ofComDe.trim()) {
            alert('Ingresá el campo "El Of. Com. De".');
            return;
        }

        const accionDesc = this.actaForm.tipo === 'BAJA'
            ? `dar de BAJA ${items.length} elemento(s) de la unidad "${this.actaUnidadObj?.nombre_de_la_unidad || ''}"`
            : `dar de ALTA ${items.length} elemento(s) en la unidad "${this.actaUnidadObj?.nombre_de_la_unidad || ''}"`;

        if (!confirm(`¿Confirmás ${accionDesc} y generar el Acta Nº ${this.actaForm.nroActa.trim()} en PDF?`)) {
            return;
        }

        const requests: Observable<any>[] = [];

        if (this.actaForm.tipo === 'BAJA') {
            for (const item of items) {
                const origQty = item.cantidadOriginal ?? item.cantidad;
                if (item.cantidad >= origQty) {
                    requests.push(this.inspeccionesService.delete(item.id!));
                } else {
                    requests.push(
                        this.inspeccionesService.update(item.id!, {
                            id_unidad: this.actaUnidadId,
                            equipo: item.equipo,
                            componente: item.componente,
                            nro_serie: item.nro_serie || null,
                            cantidad: origQty - item.cantidad
                        })
                    );
                }
            }
        } else {
            for (const item of items) {
                requests.push(
                    this.inspeccionesService.create({
                        id_unidad: this.actaUnidadId,
                        equipo: item.equipo,
                        componente: item.componente,
                        nro_serie: item.nro_serie || null,
                        cantidad: item.cantidad
                    })
                );
            }
        }

        this.savingActa = true;
        forkJoin(requests).subscribe({
            next: () => {
                this.savingActa = false;
                this.pdfService.generateActaInspeccionPDF(this.actaForm, items);
                this.showActaModal = false;

                if (this.hasActiveFilter) {
                    this.loadInspecciones();
                }

                alert(
                    this.actaForm.tipo === 'BAJA'
                        ? 'Acta de Baja generada y material dado de baja correctamente.'
                        : 'Acta de Alta generada y material agregado correctamente a la unidad.'
                );
            },
            error: (err) => {
                this.savingActa = false;
                alert('Error al actualizar la unidad en el servidor: ' + (err?.error?.message || 'Error de servidor'));
            }
        });
    }

    // ── Reporte PDF ────────────────────────────────────────────────────────

    downloadPdf(): void {
        if (!this.selectedUnidad) return;
        const filterLabel = [this.activeSerieFilter ? `Serie: ${this.activeSerieFilter}` : '', this.tableSearchText.trim()]
            .filter(Boolean)
            .join(' | ');
        this.pdfService.exportInspeccionesUnidad(
            this.selectedUnidad,
            this.filteredInspecciones,
            filterLabel || undefined
        );
    }

    // ── Navegación ─────────────────────────────────────────────────────────

    onProfileClick(): void {
        this.router.navigate(['/dashboard/profile']);
    }

    goToSelector(): void {
        this.router.navigate(['/selector']);
    }

    logout(): void {
        this.stateService.reset();
        this.auth.logout();
        this.router.navigate(['/login']);
    }
}
