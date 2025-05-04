import React, { useState, useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery, useMutation } from "@tanstack/react-query";
import { z } from "zod";
import { motion } from "framer-motion";
import { Search, Phone, MapPin, Bot } from "lucide-react";

import Layout from "../components/Layout";
import { useTRPC } from "../database/trpc";

import {
    Accordion,
    AccordionContent,
    AccordionItem,
    AccordionTrigger,
} from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader } from "@/components/ui/card";

const NodeTypeEnum = z.enum(["Entrance", "Intermediary", "Staircase", "Elevator", "Location", "Help_Desk"]);
const NodeSchema = z.object({
    id: z.number(),
    type: NodeTypeEnum,
    description: z.string(),
    lat: z.number(),
    long: z.number(),
}).nullable();
const BuildingSchema = z.object({
    id: z.number(),
    name: z.string(),
    address: z.string(),
    phoneNumber: z.string(),
});
const LocationSchema = z.object({
    id: z.number(),
    floor: z.number(),
    suite: z.string().nullable(),
    buildingId: z.number(),
    building: BuildingSchema,
    nodeID: z.number().nullable(),
    node: NodeSchema,
});
const ServiceSchema = z.object({
    service: z.object({
        id: z.number(),
        name: z.string(),
    }),
});
const DepartmentSchema = z.object({
    id: z.number(),
    name: z.string(),
    description: z.string().nullable(),
    phoneNumber: z.string(),
    DepartmentServices: z.array(ServiceSchema),
    Location: z.array(LocationSchema),
});
type Department = z.infer<typeof DepartmentSchema>;

type GPTResponse = {
    reply: string;
    action: "selectDepartment" | "awaitDirectionsConfirmation" | "goToDepartmentDirections" | null;
    params?: { name?: string };
};

const DEPARTMENT_CATEGORIES = {
    "Primary Care": ["Family Medicine", "Internal Medicine", "Pediatrics", "General Practice"],
    "Specialty Care": ["Cardiology", "Dermatology", "Neurology", "Orthopedics", "Oncology"],
    "Surgical Services": ["General Surgery", "Vascular Surgery", "Plastic Surgery", "Neurosurgery"],
    "Women's Health": ["Obstetrics", "Gynecology", "Women's Health", "Breast Health"],
    "Mental Health": ["Psychiatry", "Psychology", "Behavioral Health", "Counseling"],
    "Diagnostic Services": ["Radiology", "Laboratory", "Imaging", "Pathology"],
    Rehabilitation: ["Physical Therapy", "Occupational Therapy", "Speech Therapy", "Rehabilitation"],
    "Emergency & Urgent Care": ["Emergency", "Urgent Care", "Trauma", "Critical Care"],
    "Other Services": [],
} as const;

const DirectoryPage: React.FC = () => {
    const navigate = useNavigate();
    const trpc = useTRPC();

    const [searchTerm, setSearchTerm] = useState("");
    const [selectedDepartment, setSelectedDepartment] = useState<Department | null>(null);
    const [chatOpen, setChatOpen] = useState(false);
    const [chatInput, setChatInput] = useState("");
    const [chatHistory, setChatHistory] = useState<{ role: "user" | "assistant"; message: string }[]>([]);
    const [pendingLocationRequest, setPendingLocationRequest] = useState(false);
    const chatBoxRef = useRef<HTMLDivElement>(null);

    const { data: departmentsData, isLoading } = useQuery(
        trpc.directories.getAllDepartments.queryOptions()
    );
    const askMutation = useMutation(trpc.chat.ask.mutationOptions());

    const departmentsResult = departmentsData
        ? z.array(DepartmentSchema).safeParse(departmentsData)
        : { success: false };
    const departments = departmentsResult.success ? departmentsResult.data : [];

    useEffect(() => {
        if (departments.length > 0 && !selectedDepartment) {
            setSelectedDepartment(departments[0]);
        }
    }, [departments, selectedDepartment]);

    const filteredDepartments = departments.filter((dept) =>
        dept.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        dept.description?.toLowerCase().includes(searchTerm.toLowerCase())
    );

    const groupedDepartments = Object.entries(DEPARTMENT_CATEGORIES).reduce(
        (acc, [category]) => {
            const depts = filteredDepartments.filter((dept) => {
                const deptText = `${dept.name} ${dept.description || ""}`.toLowerCase();
                return category === "Other Services"
                    ? !Object.entries(DEPARTMENT_CATEGORIES).some(
                        ([cat]) =>
                            cat !== "Other Services" &&
                            DEPARTMENT_CATEGORIES[cat as keyof typeof DEPARTMENT_CATEGORIES].some((k) =>
                                deptText.includes(k.toLowerCase())
                            )
                    )
                    : DEPARTMENT_CATEGORIES[category as keyof typeof DEPARTMENT_CATEGORIES].some((k) =>
                        deptText.includes(k.toLowerCase())
                    );
            });
            if (depts.length > 0) {
                acc[category as keyof typeof DEPARTMENT_CATEGORIES] = depts;
            }
            return acc;
        },
        {} as Record<keyof typeof DEPARTMENT_CATEGORIES, Department[]>
    );

    const goToDirections = () => {
        const location = selectedDepartment?.Location[0];
        if (!location) return;
        navigate("/floorplan", {
            state: {
                building: location.building.name,
                destination: location.suite ?? "",
            },
        });
    };

    const handleChatInput = async (text: string) => {
        if (!text) return;
        setChatHistory((prev) => [...prev, { role: "user", message: text }]);

        try {
            const result = await askMutation.mutateAsync({ message: text });
            const parsed: GPTResponse = JSON.parse(result.raw);
            setChatHistory((prev) => [...prev, { role: "assistant", message: parsed.reply }]);

            if (parsed.action === "selectDepartment" && parsed.params?.name) {
                const match = departments.find(
                    (d) =>
                        d.name.trim().toLowerCase() ===
                        parsed.params!.name!.trim().toLowerCase()
                );
                if (match) setSelectedDepartment(match);
            }

            if (parsed.action === "awaitDirectionsConfirmation") {
                setPendingLocationRequest(true);
            }

            if (parsed.action === "goToDepartmentDirections") {
                goToDirections();
                setPendingLocationRequest(false);
            }
        } catch (err) {
            console.error("GPT error:", err);
            setChatHistory((prev) => [
                ...prev,
                { role: "assistant", message: "Sorry, I couldn't understand that." },
            ]);
        }
    };

    useEffect(() => {
        if (pendingLocationRequest && chatInput.toLowerCase().includes("yes")) {
            goToDirections();
            setPendingLocationRequest(false);
            setChatInput("");
        }
    }, [chatInput]);

    useEffect(() => {
        chatBoxRef.current?.scrollIntoView({ behavior: "smooth" });
    }, [chatHistory]);

    const startVoiceRecognition = () => {
        const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

        if (!SpeechRecognition) {
            alert("Speech recognition not supported in this browser.");
            return;
        }

        const recognition = new SpeechRecognition();
        recognition.lang = "en-US";
        recognition.interimResults = false;
        recognition.maxAlternatives = 1;

        recognition.onresult = (event: any) => {
            const spokenText = event.results[0][0].transcript;
            setChatInput(spokenText);
            handleChatInput(spokenText);
        };

        recognition.onerror = (event: any) => {
            console.error("Speech recognition error: ", event.error);
        };

        recognition.start();
    };

    if (isLoading) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-white">
                <div className="h-12 w-12 animate-spin rounded-full border-4 border-t-[#012D5A] border-gray-200" />
            </div>
        );
    }

    return (
        <Layout>
            <div className="min-h-screen bg-[#F2F2F2]">
                {/* Floating Chat Button */}
                <div className="fixed bottom-6 right-6 z-50">
                    <Button onClick={() => setChatOpen(!chatOpen)} className="rounded-full p-4 bg-[#012D5A] hover:bg-[#01356A]">
                        <Bot className="h-6 w-6 text-white" />
                    </Button>
                </div>

                {/* Chat UI */}
                {chatOpen && (
                    <div className="fixed bottom-24 right-6 w-80 h-[500px] bg-white shadow-lg border rounded-lg flex flex-col overflow-hidden z-50">
                        <div className="flex-1 overflow-y-auto p-3 space-y-2">
                            {chatHistory.map((msg, idx) => (
                                <div
                                    key={idx}
                                    className={`p-2 rounded-lg text-sm max-w-[80%] whitespace-pre-wrap ${
                                        msg.role === "user"
                                            ? "ml-auto bg-blue-100 text-right"
                                            : "mr-auto bg-gray-100 text-left"
                                    }`}
                                >
                                    {msg.message}
                                </div>
                            ))}
                            <div ref={chatBoxRef} />
                        </div>
                        <form
                            onSubmit={(e) => {
                                e.preventDefault();
                                handleChatInput(chatInput.trim());
                                setChatInput("");
                            }}
                            className="p-3 border-t flex gap-2"
                        >
                            <Input
                                value={chatInput}
                                onChange={(e) => setChatInput(e.target.value)}
                                placeholder="Ask about a department..."
                                className="flex-1"
                            />
                            <Button type="submit" className="bg-blue-600 text-white">Ask</Button>
                            <Button type="button" onClick={startVoiceRecognition} className="bg-gray-200">🎤</Button>
                        </form>
                    </div>
                )}

                {/* Search Bar */}
                <div className="bg-gradient-to-r from-primary to-secondary text-white p-8 text-center mt-12 rounded-lg">
                    <div className="max-w-6xl mx-auto flex flex-col gap-4">
                        <h1 className="text-4xl font-bold">What are you looking for?</h1>
                        <p className="text-lg text-white">Find a specialty, department or service in a second</p>
                        <form onSubmit={(e) => e.preventDefault()} className="flex-grow">
                            <div className="flex shadow-sm rounded-lg bg-white">
                                <div className="relative flex-grow">
                                    <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none">
                                        <Search className="h-5 w-5 text-slate-400" />
                                    </div>
                                    <Input
                                        type="search"
                                        placeholder="Search departments, services, or locations..."
                                        className="block w-full pl-12 pr-4 py-6 text-lg border-0 text-black"
                                        value={searchTerm}
                                        onChange={(e) => setSearchTerm(e.target.value)}
                                    />
                                </div>
                                <Button type="submit" className="px-6 py-6 bg-[#012D5A] text-white rounded-r-lg">Search</Button>
                            </div>
                        </form>
                    </div>
                </div>

                {/* Main Content */}
                <main className="flex-1 max-w-7xl mx-auto px-6 py-12">
                    <div className="flex flex-col md:flex-row gap-8">
                        {/* Sidebar */}
                        <div className="w-full md:w-64 lg:w-72">
                            <motion.div initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.6 }} className="space-y-4">
                                <h2 className="text-lg font-semibold text-[#012D5A]">Healthcare Services</h2>
                                <Card className="max-h-[500px] overflow-y-auto shadow-sm">
                                    <CardContent>
                                        <Accordion type="single" collapsible>
                                            {Object.entries(groupedDepartments).map(([category, depts]) => (
                                                <AccordionItem value={category} key={category}>
                                                    <AccordionTrigger className="text-left font-medium">{category}</AccordionTrigger>
                                                    <AccordionContent>
                                                        {depts.map((dept) => (
                                                            <Button
                                                                key={dept.id}
                                                                variant="ghost"
                                                                className={`w-full justify-start text-left truncate ${
                                                                    selectedDepartment?.id === dept.id
                                                                        ? "bg-[#86A2B6] text-white"
                                                                        : "text-[#004170] hover:bg-[#86A2B6] hover:text-white"
                                                                }`}
                                                                title={dept.name}
                                                                onClick={() => setSelectedDepartment(dept)}
                                                            >
                                                                {dept.name}
                                                            </Button>
                                                        ))}
                                                    </AccordionContent>
                                                </AccordionItem>
                                            ))}
                                        </Accordion>
                                    </CardContent>
                                </Card>
                            </motion.div>
                        </div>

                        {/* Department Details */}
                        <div className="flex-1">
                            {selectedDepartment && (
                                <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }} className="space-y-8">
                                    <Card className="bg-[#004170FF] text-white p-8 text-center mt-12 rounded-lg">
                                        <h1 className="text-4xl font-bold">{selectedDepartment.name}</h1>
                                    </Card>

                                    <div className="grid gap-8 md:grid-cols-2">
                                        <Card>
                                            <CardHeader className="flex items-center gap-2">
                                                <Phone className="w-5 h-5 text-muted-foreground" />
                                                <h3 className="text-[#004170FF] font-semibold">Contact</h3>
                                            </CardHeader>
                                            <CardContent className="flex flex-col gap-4">
                                                <p className="text-slate-500">{selectedDepartment.phoneNumber}</p>
                                                <a href={`tel:${selectedDepartment.phoneNumber}`} className="w-fit">
                                                    <Button variant="outline" className="bg-primary text-white">Call Now</Button>
                                                </a>
                                            </CardContent>
                                        </Card>

                                        <Card>
                                            <CardHeader className="flex items-center gap-2">
                                                <MapPin className="w-5 h-5 text-muted-foreground" />
                                                <h3 className="text-[#004170FF] font-semibold">Location</h3>
                                            </CardHeader>
                                            <CardContent className="flex flex-col gap-4">
                                                <p className="text-slate-500">
                                                    {selectedDepartment.Location[0]?.building.name}
                                                    {selectedDepartment.Location[0]?.suite && `, Suite ${selectedDepartment.Location[0].suite}`}
                                                </p>
                                                <Button
                                                    variant="outline"
                                                    onClick={goToDirections}
                                                    className="bg-[#004170FF] text-white"
                                                >
                                                    Get Directions
                                                </Button>
                                            </CardContent>
                                        </Card>
                                    </div>

                                    {selectedDepartment.DepartmentServices.length > 0 && (
                                        <Card>
                                            <CardHeader>
                                                <h4 className="text-lg font-medium text-[#012D5A]">Services</h4>
                                            </CardHeader>
                                            <CardContent className="flex flex-wrap gap-2">
                                                {selectedDepartment.DepartmentServices.map((s) => (
                                                    <span
                                                        key={s.service.id}
                                                        className="inline-block bg-[#86A2B6FF] text-white text-sm font-medium px-4 py-2 rounded-md"
                                                    >
                                                        {s.service.name}
                                                    </span>
                                                ))}
                                            </CardContent>
                                        </Card>
                                    )}
                                </motion.div>
                            )}
                        </div>
                    </div>
                </main>
            </div>
        </Layout>
    );
};

export default DirectoryPage;
